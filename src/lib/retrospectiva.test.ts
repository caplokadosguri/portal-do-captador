import { describe, expect, it } from 'vitest';
import { linhasRetrospectiva, primeiroNome, textoDoTempo } from './retrospectiva';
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

  it('selos por prioridade, todos com pelo menos um', () => {
    const vs = [
      visao('a', 'Ana Teste', '2019-05-01', 91, 20, { doacoes: [{ id: 'Da', criada_em: '2019-05-01', campanha: 'Jogo dos Amigos 2019' }] } as never),
      ...Array.from({ length: 9 }, (_, i) => visao(String(i + 1), `Pessoa${i}`, `2024-0${(i % 8) + 1}-10`, 30, 30)),
      visao('z', 'Zeca Teste', '2026-11-03', 1, 300),
    ];
    const l = linhasRetrospectiva(vs, 2026);
    const ana = l.find((x) => x.primeiroNome === 'Ana')!;
    expect(ana).toMatchObject({ mensalDesde: 'maio de 2019', tempo: '7 anos e 7 meses', mesesNoAno: 12, selo1: 'Entre os 10% doadores mais antigos do CASD', selo2: 'Presente em todos os 12 meses de 2026' });
    const zeca = l.find((x) => x.primeiroNome === 'Zeca')!;
    expect(zeca.selo1).toBe('Entre os 10% que mais contribuem com o CASD');
    expect(zeca.selo2).toBe('Chegou na reta final de 2026');
    expect(l.every((x) => x.selo1)).toBe(true);
    expect(ana.arquivo).toBe('Ana_a0000000.mp4');
    expect(JSON.stringify(l)).not.toMatch(/R\$|@|\d{4,}-\d{4}/);
  });
});
