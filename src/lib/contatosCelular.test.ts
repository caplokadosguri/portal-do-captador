import { describe, expect, it } from 'vitest';
import { contatosParaCelular } from './contatosCelular';

// Dados inventados.
const v = (id: string, nome: string, celular: string, doacoes: object[], situacao = 'em_dia') =>
  ({ doador: { id, nome, celular, telefone: null, email: `${id}@exemplo.com` }, doacoes, situacao, vinculados: [] }) as never;

describe('contatos para o celular', () => {
  it('nome no formato Nome - Doador tipo - STATUS, um por número', () => {
    const r = contatosParaCelular([
      v('1', 'Ana Exemplo', '(12) 99999-0001', [{ frequencia: 'Mensal', status: 'Ativa', valor: 30, criada_em: '2024-01-01' }]),
      v('2', 'Bruno Exemplo', '12999990002', [{ frequencia: 'Única', status: 'Finalizada', valor: 100, criada_em: '2026-05-01' }]),
      v('3', 'Caio Exemplo', '12999990003', [{ frequencia: 'Mensal', status: 'Inativa', valor: 20, criada_em: '2023-01-01' }]),
      v('4', 'Ana E.', '+55 12 99999-0001', [{ frequencia: 'Única', status: 'Finalizada', valor: 10, criada_em: '2022-01-01' }]),
      v('5', 'Dora Exemplo', '12999990005', [{ frequencia: 'Mensal', status: 'Ativa', valor: 30, criada_em: '2024-01-01' }], 'atraso_2'),
      v('6', 'Eva Exemplo', '12999990006', [{ frequencia: 'Única', status: 'Finalizada', valor: 10, criada_em: '2024-03-01' }]),
      v('7', 'Sem Número', '', [{ frequencia: 'Única', status: 'Finalizada', valor: 10, criada_em: '2022-01-01' }]),
    ], '2026-12-27');
    expect(r.total).toBe(5);
    expect(r.vcf).toContain('FN:Ana Exemplo - Doador recorrente - ATIVO');
    expect(r.vcf).toContain('FN:Bruno Exemplo - Doador pontual - ATIVO');
    expect(r.vcf).toContain('FN:Caio Exemplo - Doador recorrente - INATIVO');
    expect(r.vcf).toContain('FN:Dora Exemplo - Doador recorrente - INADIMPLENTE');
    expect(r.vcf).toContain('FN:Eva Exemplo - Doador pontual - INATIVO');
    expect(r.vcf).toContain('TEL;TYPE=CELL:+5512999990001');
    expect(r.vcf).not.toContain('EMAIL');
  });

  it('inclui números de vinculados e quem só está nas fichas; cadastro sem doação só se doou pelas fichas', () => {
    const f = (email: string, nome: string, telefone: string, frequencia: 'mensal' | 'unica', criadaEm: string) =>
      ({ email, nome, telefone, primeiroNome: nome.split(' ')[0], tratamento: '' as const, ddd: 12, campanha: 'Doe 2026', valor: 30, frequencia, pago: true, criadaEm, membro: '' });
    const comVinculado = { ...(v('8', 'Gil Exemplo', '12999990008', [{ frequencia: 'Mensal', status: 'Ativa', valor: 30, criada_em: '2024-01-01' }]) as object),
      vinculados: [{ id: '8b', nome: 'Gil E.', celular: '12988880008', telefone: null, email: null }] } as never;
    const r = contatosParaCelular([
      comVinculado,
      v('9', 'Hana Exemplo', '12999990009', []),
      v('10', 'Ivo Exemplo', '12999990010', []),
    ], '2026-12-27', [
      f('9@exemplo.com', 'Hana Exemplo', '', 'unica', '2026-06-01'),
      f('nova@exemplo.com', 'Joana Nova', '(12) 97777-0011', 'mensal', '2026-12-20'),
    ]);
    expect(r.total).toBe(3);
    expect(r.soNasFichas).toBe(1);
    expect(r.vcf).toContain('TEL;TYPE=VOICE:+5512988880008');
    expect(r.vcf).not.toContain('Ivo Exemplo'); // cadastro sem nenhuma doação não entra
    expect(r.vcf).toContain('FN:Hana Exemplo - Doador pontual - ATIVO');
    expect(r.vcf).toContain('FN:Joana Nova - Doador recorrente - ATIVO');
  });
});
