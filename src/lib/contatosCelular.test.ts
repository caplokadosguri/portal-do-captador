import { describe, expect, it } from 'vitest';
import { contatosParaCelular } from './contatosCelular';

// Dados inventados.
const v = (id: string, nome: string, celular: string, doacoes: object[], situacao = 'em_dia') =>
  ({ doador: { id, nome, celular, telefone: null, email: 'x@exemplo.com' }, doacoes, situacao }) as never;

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
});
