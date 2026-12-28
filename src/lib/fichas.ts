import Papa from 'papaparse';
import { dddDoTelefone } from './ddd';

// Relatório de fichas da Trackmob (uma linha por formulário de doação). O arquivo traz cartão, CVV, CPF,
// endereço e IP: nada disso é lido. Fica só o que a retrospectiva usa, e só na memória do navegador.

export interface Ficha {
  email: string;
  /** Nome completo e telefone: só para os contatos do celular (nunca vão para a planilha dos vídeos). */
  nome: string;
  telefone: string;
  primeiroNome: string;
  tratamento: 'm' | 'f' | '';
  ddd: number | null;
  campanha: string;
  valor: number;
  frequencia: 'mensal' | 'unica' | '';
  pago: boolean;
  /** AAAA-MM-DD */
  criadaEm: string;
  /** Quem trouxe (membro do Jogo dos Amigos): primeiro e último nome. */
  membro: string;
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const chave = (s: string) => semAcento(s).replace(/[^a-z]/g, '');
const tituloDe = (s: string) => s.toLocaleLowerCase('pt-BR').replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('pt-BR'));
const PARTICULAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

/** "PEDRO henrique da silva" → "Pedro Silva". */
export function nomeCurto(nome: string): string {
  const p = nome.trim().split(/\s+/).filter((x) => x && !PARTICULAS.has(x.toLowerCase()));
  if (!p.length) return '';
  return tituloDe(p.length === 1 ? p[0] : `${p[0]} ${p[p.length - 1]}`);
}

const ehMembro = (k: string) => k.startsWith('membro') && k.includes('jogodosamigos') && !k.endsWith('other');

function valorDe(s: string): number {
  const t = (s ?? '').trim();
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  return Number.isFinite(n) ? n : 0;
}

export function lerFichas(csv: string): { fichas: Ficha[]; faltando: string[] } {
  const { data } = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
  const [cab = [], ...linhas] = data;
  const idx = (nome: string) => cab.findIndex((c) => chave(c) === chave(nome));
  const col = {
    email: idx('Email'), primeiro: idx('Primerio Nome') >= 0 ? idx('Primerio Nome') : idx('Primeiro Nome'), nome: idx('Nome'),
    tel: idx('Número de Telefone'), sexo: idx('Sexo'), campanha: idx('Campanha'), valor: idx('Valor'),
    freq: idx('Frequência'), status: idx('Status do Pagamento'), criado: idx('Criado em'),
  };
  const faltando = (['email', 'campanha', 'valor', 'freq', 'status', 'criado'] as const).filter((k) => col[k] < 0)
    .map((k) => ({ email: 'Email', campanha: 'Campanha', valor: 'Valor', freq: 'Frequência', status: 'Status do Pagamento', criado: 'Criado em' })[k]);
  if (faltando.length) return { fichas: [], faltando };
  // Colunas sem título no fim guardam "Rótulo: valor; Rótulo: valor" (membro do Jogo dos Amigos etc.).
  const extras = cab.map((c, i) => (c.trim() ? -1 : i)).filter((i) => i >= 0);
  const fichas: Ficha[] = [];
  for (const l of linhas) {
    const email = (l[col.email] ?? '').trim().toLowerCase();
    if (!email) continue;
    let membro = '';
    for (const i of extras) {
      for (const parte of (l[i] ?? '').split(';')) {
        const p = parte.indexOf(':');
        if (p < 0 || membro) continue;
        if (!ehMembro(chave(parte.slice(0, p)))) continue;
        const m = nomeCurto(parte.slice(p + 1));
        // "Outro", "Nenhum"… são opções da lista do formulário, não o nome de quem convidou.
        if (m && !/^(outr[oa]s?|nenhum|nenhuma|ninguem|nao sei|n\/?a)$/.test(chave(m).replace(/^naosei$/, 'nao sei'))) membro = m;
      }
    }
    const sexo = chave(l[col.sexo] ?? '');
    const freq = chave(l[col.freq] ?? '');
    const nomeBase = (col.primeiro >= 0 ? l[col.primeiro] : '') || (col.nome >= 0 ? l[col.nome] : '') || '';
    fichas.push({
      email,
      nome: tituloDe(((col.nome >= 0 ? l[col.nome] : '') || nomeBase).trim().replace(/\s+/g, ' ')),
      telefone: col.tel >= 0 ? (l[col.tel] ?? '').trim() : '',
      primeiroNome: tituloDe(nomeBase.trim().split(/\s+/)[0] ?? ''),
      tratamento: sexo === 'masculino' ? 'm' : sexo === 'feminino' ? 'f' : '',
      ddd: col.tel >= 0 ? dddDoTelefone(l[col.tel]) : null,
      campanha: (l[col.campanha] ?? '').trim(),
      valor: valorDe(l[col.valor]),
      frequencia: freq.startsWith('mensal') ? 'mensal' : freq.startsWith('unica') ? 'unica' : '',
      pago: chave(l[col.status] ?? '') === 'pago',
      criadaEm: (l[col.criado] ?? '').trim().slice(0, 10),
      membro,
    });
  }
  return { fichas, faltando: [] };
}
