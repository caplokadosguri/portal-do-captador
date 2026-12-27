// Todos os doadores como contatos do celular da Captação (.vcf), no formato
// "Nome - Doador recorrente - R$ 30" ou "Nome - Doador pontual - R$ 100".
import type { VisaoDoador } from './carteira';
import { numerosDoDoador, vcard } from './contato';
import { ehCancelada, ehPontual } from './situacao';

export type TipoContato = 'recorrente' | 'ex-recorrente' | 'pontual';

const reais = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Recorrente = doação mensal ativa hoje (valor por mês). Ex-recorrente = já teve mensal. Pontual = só doações únicas (a mais recente). */
export function etiquetaDoContato(v: VisaoDoador): { tipo: TipoContato; etiqueta: string; valor: string } | null {
  const doacoes = [...v.doacoes].sort((a, b) => (b.criada_em ?? '').localeCompare(a.criada_em ?? ''));
  if (!doacoes.length) return null;
  const ativas = doacoes.filter((d) => !ehPontual(d) && !ehCancelada(d));
  if (ativas.length) {
    const total = ativas.reduce((t, d) => t + Number(d.valor ?? 0), 0);
    return { tipo: 'recorrente', etiqueta: 'Doador recorrente', valor: reais(total) };
  }
  const mensal = doacoes.find((d) => !ehPontual(d));
  if (mensal) return { tipo: 'ex-recorrente', etiqueta: 'Doador ex-recorrente', valor: reais(Number(mensal.valor ?? 0)) };
  return { tipo: 'pontual', etiqueta: 'Doador pontual', valor: reais(Number(doacoes[0].valor ?? 0)) };
}

/** Um contato por número: se dois cadastros têm o mesmo celular, fica o de doação mais forte (recorrente > ex > pontual). */
export function contatosParaCelular(visoes: VisaoDoador[]): { vcf: string; total: number; porTipo: Record<TipoContato, number> } {
  const peso: Record<TipoContato, number> = { recorrente: 0, 'ex-recorrente': 1, pontual: 2 };
  const escolhidos = new Map<string, { v: VisaoDoador; e: NonNullable<ReturnType<typeof etiquetaDoContato>> }>();
  for (const v of visoes) {
    const e = etiquetaDoContato(v);
    const chave = numerosDoDoador(v.doador).map((n) => n.internacional ?? n.numero)[0];
    if (!e || !chave) continue;
    const atual = escolhidos.get(chave);
    if (!atual || peso[e.tipo] < peso[atual.e.tipo]) escolhidos.set(chave, { v, e });
  }
  const lista = [...escolhidos.values()].sort((a, b) => (a.v.doador.nome ?? '').localeCompare(b.v.doador.nome ?? '', 'pt-BR'));
  const porTipo: Record<TipoContato, number> = { recorrente: 0, 'ex-recorrente': 0, pontual: 0 };
  for (const { e } of lista) porTipo[e.tipo]++;
  const vcf = lista.map(({ v, e }) => vcard({ ...v.doador, email: null }, e.etiqueta, e.valor)).join('');
  return { vcf, total: lista.length, porTipo };
}
