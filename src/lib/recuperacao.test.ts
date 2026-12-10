import { describe, expect, it } from 'vitest';
import { pagoDesde, recuperacaoAtual, resumoRecuperacao, voltouAPagar, type Recuperacao } from './recuperacao';

// Dados inventados.
const rec = (recuperado_em: string, extra: Partial<Recuperacao> = {}): Recuperacao => ({
  id: recuperado_em, doador_id: 'D1', recuperado_em, inadimplente_desde: '2026-09-05', valor_mensal: 50,
  observacao: null, marcado_por: 'a@b', criado_em: recuperado_em, ...extra,
});
const paga = (data: string, valor: number) => ({ pago_em: data, status: 'Pago', vencimento: data, valor, valor_pago: valor });

describe('recuperação de inadimplentes', () => {
  it('a marcação vale até uma nova inadimplência', () => {
    expect(recuperacaoAtual([rec('2026-11-20')], '2026-09-05')?.recuperado_em).toBe('2026-11-20');
    expect(recuperacaoAtual([rec('2026-11-20')], null)).not.toBeNull();
    expect(recuperacaoAtual([rec('2026-11-20')], '2026-12-05')).toBeNull();
    expect(recuperacaoAtual([], '2026-09-05')).toBeNull();
  });

  it('soma o que foi pago desde a inadimplência', () => {
    const cc = [paga('2026-08-05', 50), paga('2026-11-21', 100), { pago_em: null, status: 'Falha grave', vencimento: '2026-10-05', valor: 50, valor_pago: null }];
    expect(pagoDesde(cc, '2026-09-05')).toBe(100);
  });

  it('sugere confirmar quem voltou a ficar em dia depois de uma cobrança', () => {
    expect(voltouAPagar({ situacao: 'em_dia', recuperacoes: [], ultimaCobranca: '2026-11-10T12:00:00Z' }, '2026-11-25')).toBe(true);
    expect(voltouAPagar({ situacao: 'em_dia', recuperacoes: [rec('2026-11-20')], ultimaCobranca: '2026-11-10T12:00:00Z' }, '2026-11-25')).toBe(false);
    expect(voltouAPagar({ situacao: 'atraso_1', recuperacoes: [], ultimaCobranca: '2026-11-10T12:00:00Z' }, '2026-11-25')).toBe(false);
    expect(voltouAPagar({ situacao: 'em_dia', recuperacoes: [], ultimaCobranca: '2026-05-10T12:00:00Z' }, '2026-11-25')).toBe(false);
  });

  it('resume recuperados e o que está em atraso', () => {
    const r = resumoRecuperacao([
      { situacao: 'em_dia', recuperacoes: [rec('2026-11-20')], recuperado: rec('2026-11-20'), cobrancas: [paga('2026-11-21', 100)], principal: { valor: 50 } },
      { situacao: 'atraso_2', recuperacoes: [], recuperado: null, cobrancas: [], principal: { valor: 30 } },
      { situacao: 'atraso_1', recuperacoes: [rec('2026-11-22')], recuperado: rec('2026-11-22'), cobrancas: [], principal: { valor: 20 } },
    ]);
    // O de atraso_1 marcado agora já conta no "por mês", mas ainda espera o pagamento na importação.
    expect(r).toEqual({ doadores: 2, recebido: 100, porMes: 100, diferencaMensal: 0, aguardandoPagamento: 1, desistiram: 0, emAtraso: 1, porMesEmAtraso: 30 });
  });

  it('voltou com outro valor: conta o novo e a diferença', () => {
    const x = rec('2026-11-25', { valor_anterior: 60, valor_mensal: 100 });
    const r = resumoRecuperacao([{ situacao: 'atraso_1', recuperacoes: [x], recuperado: x, cobrancas: [], principal: { valor: 60 } }]);
    expect(r).toMatchObject({ porMes: 100, diferencaMensal: 40 });
  });

  it('doação inativada e volta com doação nova: conta já ao marcar; recancelada depois, não', () => {
    const x = rec('2026-12-10', { valor_anterior: 30, valor_mensal: 100 });
    const antes = resumoRecuperacao([{ situacao: 'cancelado', recuperacoes: [x], recuperado: x, cobrancas: [], principal: { valor: 30, ultima_cobranca_paga: '2026-08-21' } }]);
    expect(antes).toMatchObject({ doadores: 1, porMes: 100, diferencaMensal: 70, aguardandoPagamento: 1 });
    const depois = resumoRecuperacao([{ situacao: 'cancelado', recuperacoes: [x], recuperado: x, cobrancas: [], principal: { valor: 100, ultima_cobranca_paga: '2027-02-10' } }]);
    expect(depois).toMatchObject({ doadores: 1, porMes: 0 });
  });

  it('quem pediu para parar sai do atraso e não conta como recuperado', () => {
    const d = rec('2026-11-24', { tipo: 'desistiu' });
    const r = resumoRecuperacao([{ situacao: 'atraso_1', recuperacoes: [d], recuperado: d, cobrancas: [], principal: { valor: 50 } }]);
    expect(r).toMatchObject({ doadores: 0, porMes: 0, desistiram: 1, emAtraso: 0 });
  });
});

describe('mesma pessoa com dois cadastros', () => {
  it('o secundário some da lista e o plano conta da doação mais antiga', async () => {
    const { juntarCadastros, inicioDoPlano } = await import('./carteira');
    const d = (id: string, celular: string | null) => ({ id, nome: id, email: null, celular }) as never;
    const r = juntarCadastros([d('A', null), d('B', '12999990001'), d('C', null)], [{ doador_id: 'B', principal_id: 'A' }, { doador_id: 'C', principal_id: 'B' }]);
    expect(r.doadores.map((x: { id: string }) => x.id)).toEqual(['A']);
    expect(r.principalDe('C')).toBe('A');
    expect((r.doadores[0] as { celular: string }).celular).toBe('12999990001');
    expect(r.vinculadosDe.get('A')!.map((x) => x.id)).toEqual(['B', 'C']);
    const doacao = (criada_em: string, status = 'Ativa') => ({ id: criada_em, doador_id: 'A', frequencia: 'Mensal', status, criada_em }) as never;
    expect(inicioDoPlano([doacao('2026-10-31'), doacao('2025-05-05')], null)).toBe('2025-05-05');
    expect(inicioDoPlano([doacao('2026-10-31'), doacao('2024-01-01', 'Cancelada')], null)).toBe('2026-10-31');
  });

  it('emenda a doação anterior que parou pouco antes da nova (doador contínuo)', async () => {
    const { inicioDoPlano } = await import('./carteira');
    const d = (id: string, criada_em: string, status: string, ultima_cobranca_paga: string | null, frequencia = 'Mensal') =>
      ({ id, doador_id: 'A', frequencia, status, criada_em, ultima_cobranca_paga, finalizada_em: null }) as never;
    // Antiga ainda pagava quando a nova começou: conta desde a antiga.
    expect(inicioDoPlano([d('n', '2026-05-14', 'Ativa', '2026-11-16'), d('v', '2023-05-15', 'Inativa', '2026-08-14')], null)).toBe('2023-05-15');
    // Parou 4 meses antes: ainda emenda.
    expect(inicioDoPlano([d('n', '2026-05-14', 'Ativa', null), d('v', '2023-05-15', 'Inativa', '2026-01-10')], null)).toBe('2023-05-15');
    // Último pagamento só nas cobranças importadas.
    expect(inicioDoPlano([d('n', '2026-05-14', 'Ativa', null), d('v', '2023-05-15', 'Inativa', null)], null,
      [{ doacao_id: 'v', pago_em: '2026-03-01T10:00:00' }])).toBe('2023-05-15');
    // Pausa de mais de 6 meses recomeça o plano.
    expect(inicioDoPlano([d('n', '2024-05-08', 'Ativa', null), d('v', '2019-06-07', 'Inativa', '2021-12-07')], null)).toBe('2024-05-08');
    // Emenda em cadeia e ignora doações únicas.
    expect(inicioDoPlano([
      d('n', '2026-05-14', 'Ativa', null), d('m', '2024-02-01', 'Finalizada', '2026-04-01'), d('v', '2021-01-01', 'Inativa', '2024-01-05'),
      d('u', '2015-01-01', 'Finalizada', '2024-01-01', 'Única'),
    ], null)).toBe('2021-01-01');
  });
});
