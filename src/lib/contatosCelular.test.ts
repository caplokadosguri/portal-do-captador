import { describe, expect, it } from 'vitest';
import { contatosParaCelular } from './contatosCelular';

// Dados inventados.
const v = (id: string, nome: string, celular: string, doacoes: object[]) => ({ doador: { id, nome, celular, telefone: null, email: 'x@exemplo.com' }, doacoes }) as never;

describe('contatos para o celular', () => {
  it('nome no formato Nome - Doador tipo - valor, um por número', () => {
    const r = contatosParaCelular([
      v('1', 'Ana Exemplo', '(12) 99999-0001', [{ frequencia: 'Mensal', status: 'Ativa', valor: 30, criada_em: '2024-01-01' }]),
      v('2', 'Bruno Exemplo', '12999990002', [{ frequencia: 'Única', status: 'Finalizada', valor: 50, criada_em: '2025-01-01' }, { frequencia: 'Única', status: 'Finalizada', valor: 100.5, criada_em: '2026-05-01' }]),
      v('3', 'Caio Exemplo', '12999990003', [{ frequencia: 'Mensal', status: 'Inativa', valor: 20, criada_em: '2023-01-01' }]),
      v('4', 'Ana E.', '+55 12 99999-0001', [{ frequencia: 'Única', status: 'Finalizada', valor: 10, criada_em: '2022-01-01' }]),
      v('5', 'Sem Número', '', [{ frequencia: 'Única', status: 'Finalizada', valor: 10, criada_em: '2022-01-01' }]),
    ]);
    expect(r.total).toBe(3);
    expect(r.porTipo).toEqual({ recorrente: 1, 'ex-recorrente': 1, pontual: 1 });
    expect(r.vcf).toContain('FN:Ana Exemplo - Doador recorrente - R$ 30');
    expect(r.vcf).toContain('FN:Bruno Exemplo - Doador pontual - R$ 100\\,50');
    expect(r.vcf).toContain('FN:Caio Exemplo - Doador ex-recorrente - R$ 20');
    expect(r.vcf).toContain('TEL;TYPE=CELL:+5512999990001');
    expect(r.vcf).not.toContain('EMAIL');
  });
});
