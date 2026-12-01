import { describe, expect, it } from 'vitest';
import { LIMITE_ANTES_DO_PROCESSO, marcosDoDoador } from './mapaCheckpoints';

describe('tabela de checkpoints', () => {
  it('marca antes do processo, enviado, dispensado, não enviado, pendente e próximo', () => {
    expect(LIMITE_ANTES_DO_PROCESSO).toBe('2026-10-14');
    // Doador desde 15/05/2024: marcos 15/05/24, 15/06/24, 15/11/24, 15/05/25, 15/11/25, 15/05/26, 15/11/26, 15/05/27.
    const m = marcosDoDoador('2024-05-15', '2026-12-01', ['2026-11-20T14:00:00'], []);
    expect(m.map((x) => [x.checkpoint.nome, x.data, x.estado])).toEqual([
      ['Boas-vindas', '2024-05-15', 'antes'],
      ['1ª renovação', '2024-06-15', 'antes'],
      ['6 meses', '2024-11-15', 'antes'],
      ['1 ano', '2025-05-15', 'antes'],
      ['1 ano e meio', '2025-11-15', 'antes'],
      ['2 anos', '2026-05-15', 'antes'],
      ['2 anos e meio', '2026-11-15', 'enviado'],
      ['3 anos', '2027-05-15', 'proximo'],
    ]);
    expect(m[6].enviadoEm).toBe('2026-11-20');
  });

  it('pendente até 30 dias, depois não enviado; dispensado; mensagem até 7 dias antes conta', () => {
    const hoje = '2026-12-20';
    // Marco 6 meses em 05/11/2026 (há 45 dias), 1ª renovação em 05/06/2026.
    expect(marcosDoDoador('2026-05-05', hoje, [], []).map((x) => x.estado)).toEqual(['antes', 'antes', 'nao_enviado', 'proximo']);
    expect(marcosDoDoador('2026-05-05', hoje, [], ['2026-11-05']).map((x) => x.estado)).toEqual(['antes', 'antes', 'dispensado', 'proximo']);
    expect(marcosDoDoador('2026-05-05', hoje, ['2026-10-30'], []).map((x) => x.estado)).toEqual(['antes', 'antes', 'enviado', 'proximo']);
    // Marco há 10 dias, sem mensagem: pendente.
    expect(marcosDoDoador('2026-06-10', hoje, [], [])[2]).toMatchObject({ data: '2026-12-10', estado: 'pendente' });
  });
});
