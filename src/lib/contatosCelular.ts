// Todos os doadores como contatos do celular da Captação (.vcf), no formato
// "Nome - Doador recorrente - ATIVO" (ou INADIMPLENTE / INATIVO) e "Nome - Doador pontual - ATIVO" (ou INATIVO).
import type { VisaoDoador } from './carteira';
import { numerosDoDoador, vcard } from './contato';
import { ehCancelada, ehPontual } from './situacao';
export type TipoContato = 'recorrente' | 'ex-recorrente' | 'pontual';
export type StatusContato = 'ATIVO' | 'INADIMPLENTE' | 'INATIVO';

const mesesAntes = (hoje: string, meses: number) => {
  const d = new Date(`${hoje.slice(0, 10)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - meses);
  return d.toISOString().slice(0, 10);
};

/**
 * Recorrente com doação mensal ativa: ATIVO (em dia) ou INADIMPLENTE (em atraso).
 * Recorrente sem mensal ativa: INATIVO. Pontual: ATIVO se doou (doação concluída) nos últimos 12 meses, senão INATIVO.
 */
export function etiquetaDoContato(v: VisaoDoador, hoje: string): { tipo: TipoContato; etiqueta: string; status: StatusContato } | null {
  const doacoes = [...v.doacoes].sort((a, b) => (b.criada_em ?? '').localeCompare(a.criada_em ?? ''));
  if (!doacoes.length) return null;
  if (doacoes.some((d) => !ehPontual(d) && !ehCancelada(d))) {
    const atraso = (v.situacao ?? '').startsWith('atraso');
    return { tipo: 'recorrente', etiqueta: 'Doador recorrente', status: atraso ? 'INADIMPLENTE' : 'ATIVO' };
  }
  if (doacoes.some((d) => !ehPontual(d))) return { tipo: 'ex-recorrente', etiqueta: 'Doador recorrente', status: 'INATIVO' };
  const recente = doacoes.some((d) => /finaliz|conclu|pag/i.test(d.status ?? '') && (d.criada_em ?? '') >= mesesAntes(hoje, 12));
  return { tipo: 'pontual', etiqueta: 'Doador pontual', status: recente ? 'ATIVO' : 'INATIVO' };
}

/** Um contato por número: se dois cadastros têm o mesmo celular, fica o de doação mais forte (recorrente > ex > pontual). */
export function contatosParaCelular(visoes: VisaoDoador[], hoje: string): { vcf: string; total: number; porTipo: Record<TipoContato, number> } {
  const peso: Record<TipoContato, number> = { recorrente: 0, 'ex-recorrente': 1, pontual: 2 };
  const escolhidos = new Map<string, { v: VisaoDoador; e: NonNullable<ReturnType<typeof etiquetaDoContato>> }>();
  for (const v of visoes) {
    const e = etiquetaDoContato(v, hoje);
    const chave = numerosDoDoador(v.doador).map((n) => n.internacional ?? n.numero)[0];
    if (!e || !chave) continue;
    const atual = escolhidos.get(chave);
    if (!atual || peso[e.tipo] < peso[atual.e.tipo]) escolhidos.set(chave, { v, e });
  }
  const lista = [...escolhidos.values()].sort((a, b) => (a.v.doador.nome ?? '').localeCompare(b.v.doador.nome ?? '', 'pt-BR'));
  const porTipo: Record<TipoContato, number> = { recorrente: 0, 'ex-recorrente': 0, pontual: 0 };
  for (const { e } of lista) porTipo[e.tipo]++;
  const vcf = lista.map(({ v, e }) => vcard({ ...v.doador, email: null }, e.etiqueta, e.status)).join('');
  return { vcf, total: lista.length, porTipo };
}
