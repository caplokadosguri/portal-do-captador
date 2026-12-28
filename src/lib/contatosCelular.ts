// Todos os doadores como contatos do celular da Captação (.vcf), no formato
// "Nome - Doador recorrente - ATIVO" (ou INADIMPLENTE / INATIVO) e "Nome - Doador pontual - ATIVO" (ou INATIVO).
// Fontes: os cadastros do portal (com os números dos cadastros vinculados) e, se for escolhido, o relatório de fichas
// (quem doou e ainda não está no portal). As fichas são lidas só no navegador.
import type { VisaoDoador } from './carteira';
import type { Ficha } from './fichas';
import { nomeNaAgenda, numerosDoDoador, telefoneInternacional } from './contato';
import { ehCancelada, ehPontual } from './situacao';

export type TipoContato = 'recorrente' | 'ex-recorrente' | 'pontual';
export type StatusContato = 'ATIVO' | 'INADIMPLENTE' | 'INATIVO';
type Etiqueta = { tipo: TipoContato; etiqueta: string; status: StatusContato };

const diasAntes = (hoje: string, dias: number) => {
  const d = new Date(`${hoje.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
};

/** Pelas fichas: mensal paga nos últimos 45 dias = ATIVO; já teve mensal = INATIVO; única paga em 12 meses = ATIVO. */
function etiquetaPelasFichas(fichas: Ficha[], hoje: string): Etiqueta {
  const pagas = fichas.filter((f) => f.pago);
  if (fichas.some((f) => f.frequencia === 'mensal')) {
    const recente = pagas.some((f) => f.frequencia === 'mensal' && f.criadaEm >= diasAntes(hoje, 45));
    return { tipo: recente ? 'recorrente' : 'ex-recorrente', etiqueta: 'Doador recorrente', status: recente ? 'ATIVO' : 'INATIVO' };
  }
  const recente = pagas.some((f) => f.criadaEm >= diasAntes(hoje, 365));
  return { tipo: 'pontual', etiqueta: 'Doador pontual', status: recente ? 'ATIVO' : 'INATIVO' };
}

/**
 * Recorrente com doação mensal ativa: ATIVO (em dia) ou INADIMPLENTE (em atraso).
 * Recorrente sem mensal ativa: INATIVO. Pontual: ATIVO se doou (doação concluída) nos últimos 12 meses, senão INATIVO.
 * Cadastro sem doação no portal: só entra se tiver doação paga nas fichas (quem nunca doou não recebe vídeo).
 */
export function etiquetaDoContato(v: VisaoDoador, hoje: string, fichas: Ficha[] = []): Etiqueta | null {
  const doacoes = [...v.doacoes].sort((a, b) => (b.criada_em ?? '').localeCompare(a.criada_em ?? ''));
  if (!doacoes.length) return fichas.some((f) => f.pago) ? etiquetaPelasFichas(fichas, hoje) : null;
  if (doacoes.some((d) => !ehPontual(d) && !ehCancelada(d))) {
    const atraso = (v.situacao ?? '').startsWith('atraso');
    return { tipo: 'recorrente', etiqueta: 'Doador recorrente', status: atraso ? 'INADIMPLENTE' : 'ATIVO' };
  }
  if (doacoes.some((d) => !ehPontual(d))) return { tipo: 'ex-recorrente', etiqueta: 'Doador recorrente', status: 'INATIVO' };
  const recente = doacoes.some((d) => /finaliz|conclu|pag/i.test(d.status ?? '') && (d.criada_em ?? '') >= diasAntes(hoje, 365));
  return { tipo: 'pontual', etiqueta: 'Doador pontual', status: recente ? 'ATIVO' : 'INATIVO' };
}

const escapar = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
function cartao(nome: string | null, e: Etiqueta, numeros: string[]): string {
  const n = escapar(nomeNaAgenda(nome, e.etiqueta, e.status));
  return ['BEGIN:VCARD', 'VERSION:3.0', `N:;${n};;;`, `FN:${n}`, ...numeros.map((t, i) => `TEL;TYPE=${i === 0 ? 'CELL' : 'VOICE'}:+${t}`),
    'NOTE:Doador CASD', 'END:VCARD'].join('\r\n') + '\r\n';
}

const peso: Record<TipoContato, number> = { recorrente: 0, 'ex-recorrente': 1, pontual: 2 };
type Contato = { nome: string | null; e: Etiqueta; numeros: string[]; origem: 'portal' | 'fichas' };

/** Um contato por número: se o mesmo número aparece em dois lugares, fica o de doação mais forte (recorrente > ex > pontual). */
export function contatosParaCelular(visoes: VisaoDoador[], hoje: string, fichas: Ficha[] = []) {
  const fichasDe = new Map<string, Ficha[]>();
  for (const f of fichas) fichasDe.set(f.email, [...(fichasDe.get(f.email) ?? []), f]);
  const contatos: Contato[] = [];
  const emailsDoPortal = new Set<string>();

  for (const v of visoes) {
    const cadastros = [v.doador, ...(v.vinculados ?? [])];
    const emails = cadastros.map((d) => (d.email ?? '').trim().toLowerCase()).filter(Boolean);
    emails.forEach((x) => emailsDoPortal.add(x));
    const minhas = emails.flatMap((x) => fichasDe.get(x) ?? []);
    const numeros = [...new Set(cadastros.flatMap((d) => numerosDoDoador(d).map((n) => n.internacional).filter((x): x is string => !!x)))];
    // Sem número no portal: tenta o das fichas.
    if (!numeros.length) for (const f of minhas) { const t = telefoneInternacional(f.telefone); if (t && !numeros.includes(t)) numeros.push(t); }
    const e = etiquetaDoContato(v, hoje, minhas);
    if (!numeros.length || !e) continue;
    contatos.push({ nome: v.doador.nome, e, numeros, origem: 'portal' });
  }

  // Quem está nas fichas e não no portal (por exemplo, quem doou depois da última importação).
  for (const [email, lista] of fichasDe) {
    if (emailsDoPortal.has(email) || !lista.some((f) => f.pago)) continue;
    const numeros = [...new Set(lista.map((f) => telefoneInternacional(f.telefone)).filter((x): x is string => !!x))];
    if (!numeros.length) continue;
    const recente = [...lista].sort((a, b) => b.criadaEm.localeCompare(a.criadaEm))[0];
    contatos.push({ nome: recente.nome || recente.primeiroNome || null, e: etiquetaPelasFichas(lista, hoje), numeros, origem: 'fichas' });
  }

  // Um contato por número.
  const porNumero = new Map<string, Contato>();
  for (const c of contatos) {
    const ja = c.numeros.map((n) => porNumero.get(n)).find(Boolean);
    if (ja && peso[ja.e.tipo] <= peso[c.e.tipo]) continue;
    if (ja) ja.numeros.forEach((n) => porNumero.delete(n));
    c.numeros.forEach((n) => porNumero.set(n, c));
  }
  const lista = [...new Set(porNumero.values())].sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'));
  const porStatus: Record<string, number> = {};
  for (const c of lista) { const k = `${c.e.etiqueta} - ${c.e.status}`; porStatus[k] = (porStatus[k] ?? 0) + 1; }
  return {
    vcf: lista.map((c) => cartao(c.nome, c.e, c.numeros)).join(''),
    total: lista.length,
    doPortal: lista.filter((c) => c.origem === 'portal').length,
    soNasFichas: lista.filter((c) => c.origem === 'fichas').length,
    porStatus,
  };
}
