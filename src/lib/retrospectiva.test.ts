import { describe, expect, it } from 'vitest';
import { linhasPontuais, linhasRetrospectiva, primeiroNome, textoDoTempo } from './retrospectiva';
import type { Ficha } from './fichas';
import type { VisaoDoador } from './carteira';

const visao = (id: string, nome: string, inicio: string, meses: number, valor: number, extra: Partial<VisaoDoador> = {}) => ({
  doador: { id: `${id}0000000-x`, nome },
  inicio,
  plano: { mesesDeDoacao: meses },
  valorMensal: valor,
  recuperado: null,
  rel: null,
  doacoes: [{ id: `D${id}`, criada_em: inicio, campanha: null }],
  cobrancas: Array.from({ length: 12 }, (_, i) => ({ id: `C${id}${i}`, doacao_id: `D${id}`, vencimento: `2026-${String(i + 1).padStart(2, '0')}-05`, pago_em: inicio <= `2026-${String(i + 1).padStart(2, '0')}-05` ? `2026-${String(i + 1).padStart(2, '0')}-05` : null, competencia: `${String(i + 1).padStart(2, '0')}/2026` })),
  ...extra,
}) as unknown as VisaoDoador;

describe('retrospectiva', () => {
  it('textos', () => {
    expect(textoDoTempo(43)).toBe('3 anos e 7 meses');
    expect(textoDoTempo(12)).toBe('1 ano');
    expect(textoDoTempo(5)).toBe('5 meses');
    expect(primeiroNome('MARIA da silva')).toBe('Maria');
  });

  it('selos por prioridade, no máximo dois', () => {
    const vs = [
      visao('a', 'Ana Teste', '2019-05-01', 91, 20, { doacoes: [{ id: 'Da', criada_em: '2019-05-01', campanha: 'Jogo dos Amigos 2019', valor: 20 }], doador: { id: 'a0000000-x', nome: 'Ana Teste', celular: '(61) 99999-0000' } } as never),
      ...Array.from({ length: 9 }, (_, i) => visao(String(i + 1), `Pessoa${i}`, `2024-0${(i % 8) + 1}-10`, 30, 30)),
      visao('z', 'Zeca Teste', '2026-11-03', 1, 300),
    ];
    const l = linhasRetrospectiva(vs, 2026);
    const ana = l.find((x) => x.primeiroNome === 'Ana')!;
    expect(ana).toMatchObject({ mensalDesde: 'maio de 2019', anoInicio: 2019, tempo: '7 anos e 7 meses', campanha: 'Jogo dos Amigos 2019', ddd: 61 });
    expect(ana.mesesComDoacao).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(ana.selos).toEqual([
      { tipo: 'ranking', pct: 10, texto: 'Entre os 10% doadores mais antigos do CASD' },
      { tipo: 'estado_raro', pct: 1, texto: 'A única pessoa que doou do Distrito Federal' },
    ]);
    const zeca = l.find((x) => x.primeiroNome === 'Zeca')!;
    expect(zeca.selos.map((s) => s.tipo)).toEqual(['ranking', 'reta_final']);
    expect(zeca.mesesComDoacao).toEqual([11, 12]);
    expect(ana.arquivo).toBe('Ana_a0000000.mp4');
    expect(JSON.stringify(l)).not.toMatch(/@|\d{4,}-\d{4}/);
  });

  it('doação única vem das fichas, sem quem já é mensal', () => {
    const f = (email: string, campanha: string, valor: number, data: string, extra: Partial<Ficha> = {}): Ficha =>
      ({ email, primeiroNome: 'Carla', tratamento: 'f', ddd: 92, campanha, valor, frequencia: 'unica', pago: true, criadaEm: data, membro: '', ...extra });
    const vs = [visao('a', 'Ana Teste', '2019-05-01', 91, 20, { doador: { id: 'a0000000-x', nome: 'Ana', email: 'ana@exemplo.com' } } as never)];
    const fichas = [
      f('carla@exemplo.com', 'Jogo dos Amigos 2026', 100, '2026-05-10', { membro: 'Pedro Souza' }),
      f('carla@exemplo.com', 'Jogo dos Amigos 2026', 50, '2026-06-01'),
      f('davi@exemplo.com', 'Doe 2026', 30, '2026-10-02', { primeiroNome: 'Davi', tratamento: 'm', ddd: 12 }),
      f('ana@exemplo.com', 'Doe 2026', 30, '2026-03-02'),
      f('eva@exemplo.com', 'Jogo dos Amigos 2026', 20, '2026-05-02', { pago: false }),
      f('ivo@exemplo.com', 'Jogo dos Amigos 2025', 20, '2025-05-02'),
    ];
    const l = linhasPontuais(fichas, vs, 2026);
    expect(l.map((x) => x.primeiroNome)).toEqual(['Carla', 'Davi']);
    expect(l[0]).toMatchObject({ total: 150, campanha: 'Jogo dos Amigos 2026', membro: 'Pedro Souza', mesesComDoacao: [5, 6], foraDeCampanha: false, doadoresCampanha: 1 });
    expect(l[1]).toMatchObject({ foraDeCampanha: true, ddd: 12, maisLonge: false });
    expect(l[1].selos.map((s) => s.tipo)).toContain('reta_final');
    expect(l[0].codigo).toMatch(/^u[0-9a-z]{7}$/);
  });
});

describe('campanha de ano anterior', () => {
  it('tira o ano quando a página é de antes do início', () => {
    const v = visao('g', 'Gil Teste', '2025-05-16', 19, 50, { doacoes: [{ id: 'Dg', criada_em: '2025-05-16', campanha: 'Jogo dos Amigos 2022 - Doadores', valor: 50 }] } as never);
    const w = visao('h', 'Hugo Teste', '2022-05-16', 55, 50, { doacoes: [{ id: 'Dh', criada_em: '2022-05-16', campanha: 'Jogo dos Amigos 2022 - Doadores', valor: 50 }] } as never);
    const l = linhasRetrospectiva([v, w], 2026);
    expect(l.find((x) => x.primeiroNome === 'Gil')?.campanha).toBe('Jogo dos Amigos');
    expect(l.find((x) => x.primeiroNome === 'Hugo')?.campanha).toBe('Jogo dos Amigos 2022 - Doadores');
  });
});

describe('dia especial', () => {
  it('reconhece datas fixas e móveis', async () => {
    const { diaEspecial } = await import('./retrospectiva');
    expect(diaEspecial('2026-05-10')).toBe('Dia das Mães');
    expect(diaEspecial('2026-08-09')).toBe('Dia dos Pais');
    expect(diaEspecial('2026-12-01')).toBe('Dia de Doar');
    expect(diaEspecial('2025-12-02')).toBe('Dia de Doar');
    expect(diaEspecial('2026-10-12')).toBe('Dia das Crianças');
    expect(diaEspecial('2026-05-11')).toBeNull();
  });
});

describe('fichas', () => {
  it('lê só os campos da retrospectiva', async () => {
    const { lerFichas, nomeCurto } = await import('./fichas');
    expect(nomeCurto('PEDRO henrique da silva')).toBe('Pedro Silva');
    const csv = [
      'Nome;Primerio Nome;Email;Número de Telefone;Sexo;Campanha;Número do Cartão;Valor;Frequência;Status do Pagamento;Criado em;;',
      'Carla Teste;carla;Carla@Exemplo.com;(92) 99999-0000;Feminino;Jogo dos Amigos 2026;4111111111111111;100.0;Única;Pago;2026-05-10 10:00:00 -0300;"Turma_ITA: ; Membros_do_Jogo_dos_Amigos_Novo: PEDRO henrique souza";',
    ].join('\n');
    const { fichas, faltando } = lerFichas(csv);
    expect(faltando).toEqual([]);
    expect(fichas).toEqual([{ email: 'carla@exemplo.com', primeiroNome: 'Carla', tratamento: 'f', ddd: 92, campanha: 'Jogo dos Amigos 2026', valor: 100, frequencia: 'unica', pago: true, criadaEm: '2026-05-10', membro: 'Pedro Souza' }]);
    expect(JSON.stringify(fichas)).not.toContain('4111');
  });
});

describe('quem parou ou está em atraso', () => {
  // Dados inventados.
  const cob = (id: string, meses: number[]) => meses.map((m) => ({ id: `C${id}${m}`, doacao_id: `D${id}`, vencimento: `2026-${String(m).padStart(2, '0')}-05`, pago_em: `2026-${String(m).padStart(2, '0')}-06`, competencia: `${String(m).padStart(2, '0')}/2026`, valor: 40 }));
  const parada = (id: string, nome: string, meses: number[]) => ({
    doador: { id: `${id}0000000-x`, nome, email: `${id}@exemplo.com`, celular: '(61) 99999-0000' }, inicio: null, plano: null, valorMensal: null, recuperado: null, rel: null, situacao: 'cancelada',
    doacoes: [{ id: `D${id}`, criada_em: '2026-03-01', frequencia: 'Mensal', status: 'Inativa', campanha: 'Jogo dos Amigos 2026', valor: 40 }],
    cobrancas: cob(id, meses),
  }) as unknown as VisaoDoador;
  it('2 meses ou mais vira mensal "parou"; 1 mês vira doação única "parou"', () => {
    const vs = [parada('p', 'Pedro Parou', [3, 4, 5]), parada('q', 'Quel Um Mes', [6]), visao('a', 'Ana Atraso', '2024-01-01', 30, 40, { situacao: 'atraso_1' } as never)];
    const m = linhasRetrospectiva(vs, 2026);
    expect(m.find((x) => x.primeiroNome === 'Pedro')).toMatchObject({ situacao: 'parou', mesesComDoacao: [3, 4, 5], total: 120, tempo: '' });
    expect(m.find((x) => x.primeiroNome === 'Ana')?.situacao).toBe('inadimplente');
    expect(m.some((x) => x.primeiroNome === 'Quel')).toBe(false);
    const u = linhasPontuais([], vs, 2026);
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ primeiroNome: 'Quel', situacao: 'parou', total: 40, mesesComDoacao: [6], campanha: 'Jogo dos Amigos 2026' });
  });
});
