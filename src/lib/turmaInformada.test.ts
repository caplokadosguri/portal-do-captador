import { describe, expect, it } from 'vitest';
import { interpretarTurma, resumirRespostas, turmasDasFichas } from './turmaInformada';

// Dados inventados.
describe('interpretarTurma', () => {
  const ano = 2026;
  it('lê os formatos comuns', () => {
    expect(interpretarTurma('T22', ano)).toEqual({ ano: 2022, situacao: 'formado', parente: false });
    expect(interpretarTurma('22', ano).ano).toBe(2022);
    expect(interpretarTurma('Mec-24', ano).ano).toBe(2024);
    expect(interpretarTurma('turma 1998', ano).ano).toBe(1998);
    expect(interpretarTurma("85'", ano).ano).toBe(1985);
    expect(interpretarTurma('T05', ano).ano).toBe(2005);
  });
  it('separa formados de quem ainda estuda', () => {
    expect(interpretarTurma('T26', ano).situacao).toBe('formado');
    expect(interpretarTurma('T29', ano).situacao).toBe('estudando');
  });
  it('reconhece parentes', () => {
    expect(interpretarTurma('Filho da T27', ano).parente).toBe(true);
    expect(interpretarTurma('Minha filha é T25', ano).parente).toBe(true);
    expect(interpretarTurma('mãe de aluno T30', ano).parente).toBe(true);
    expect(interpretarTurma('Turma 22', ano).parente).toBe(false);
  });
  it('sem número válido', () => {
    expect(interpretarTurma('Gloriosa', ano).situacao).toBe('sem-numero');
    expect(interpretarTurma('123', ano).situacao).toBe('sem-numero');
    expect(interpretarTurma('T45', ano).situacao).toBe('sem-numero');
  });
});

describe('resumirRespostas', () => {
  it('sugere só formado que não fala em parente', () => {
    expect(resumirRespostas(['T20'], 2026).sugerir).toBe(true);
    expect(resumirRespostas(['T29'], 2026).sugerir).toBe(false);
    expect(resumirRespostas(['T20', 'pai do T20'], 2026).sugerir).toBe(false);
    expect(resumirRespostas(['sei lá', 'T18'], 2026).ano).toBe(2018);
  });
});

describe('turmasDasFichas', () => {
  it('tira só o e-mail e a turma', () => {
    const csv = [
      'Nome;Email;Campanha;Outros',
      'Fulano;Fulano@Exemplo.com;JdA;"Turma_ITA: T21; Membros_do_Jogo_dos_Amigos_Novo: Beltrano"',
      'Ciclana;ciclana@exemplo.com;JdA;"Turma ITA: ; Como descobriu o CASD_: amigos"',
      'Fulano;fulano@exemplo.com;JdA;"Turma_ITA: 21"',
    ].join('\n');
    const r = turmasDasFichas(csv);
    expect(r.semEmail).toBe(false);
    expect([...r.respostas.entries()]).toEqual([['fulano@exemplo.com', ['T21', '21']]]);
  });
  it('avisa quando falta a coluna de e-mail', () => {
    expect(turmasDasFichas('Nome;Outros\nA;"Turma_ITA: T21"').semEmail).toBe(true);
  });
});
