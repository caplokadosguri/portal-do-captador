// Retrospectiva do ano: os dados que o vídeo personalizado de cada doador usa (script gerar_videos.py).
// Duas abas: "Mensais" (doadores recorrentes, do portal) e "Doação única" (quem doou uma vez no ano,
// do relatório de fichas lido no navegador). Sem e-mail, telefone ou documento na planilha: só o DDD.
import type { Coluna, Exportacao } from './planilha';
import type { VisaoDoador } from './carteira';
import type { Ficha } from './fichas';
import { dddDoTelefone, kmAteSJC } from './ddd';
import { desistiu } from './recuperacao';

export type TipoSelo = 'ranking' | 'voltou' | 'reta_final' | 'primeiro_ano' | 'cedo' | 'fim_campanha' | 'de_casa';
export interface Selo { tipo: TipoSelo; texto: string; pct?: number; mes?: number }

interface LinhaBase {
  codigo: string;
  primeiroNome: string;
  tratamento: 'm' | 'f' | '';
  mesesComDoacao: number[];
  total: number;
  campanha: string;
  membro: string;
  ddd: number | null;
  maisLonge: boolean;
  selos: Selo[];
  arquivo: string;
}
export interface LinhaRetrospectiva extends LinhaBase {
  mensalDesde: string;
  anoInicio: number;
  tempo: string;
  comecouComUnica: boolean;
}
export interface LinhaPontual extends LinhaBase {
  foraDeCampanha: boolean;
  doadoresCampanha: number;
  /** dd/mm do começo e do fim da campanha (sem os 2% de doações mais fora da curva de cada ponta). */
  campanhaInicio: string;
  campanhaFim: string;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function textoDoTempo(meses: number): string {
  const anos = Math.floor(meses / 12), resto = meses % 12;
  if (meses < 1) return 'menos de 1 mês';
  const a = anos ? `${anos} ${anos === 1 ? 'ano' : 'anos'}` : '';
  const m = resto ? `${resto} ${resto === 1 ? 'mês' : 'meses'}` : '';
  return [a, m].filter(Boolean).join(' e ');
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Primeiro nome com só a inicial maiúscula ("MARIA silva" → "Maria"). */
export function primeiroNome(nome: string | null): string {
  const p = (nome ?? '').trim().split(/\s+/)[0] ?? '';
  return p ? p[0].toLocaleUpperCase('pt-BR') + p.slice(1).toLocaleLowerCase('pt-BR') : '';
}

/** Campanhas que não são campanha de verdade (página de doação aberta o ano todo). */
export const semCampanha = (c: string) => !c.trim() || /p[aá]gina inicial|boas.?vindas|^inicial$|^doe( 20\d\d)?$/i.test(c.trim());
const ehJogo = (c: string) => /jogo dos amigos/i.test(c);

/** Posição de antiguidade entre os recorrentes (0 = mais antigo, 1 = mais novo). */
function posicoes(datas: { id: string; inicio: string }[]): Map<string, number> {
  const ordem = [...datas].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const n = Math.max(1, ordem.length - 1);
  return new Map(ordem.map((d, i) => [d.id, i / n]));
}

/** Corte dos 10% do topo: só quem está acima do primeiro valor fora do grupo (empates não inflam o grupo). */
const corteDoTopo = (valores: number[], fracao = 0.1) => {
  const v = [...valores].sort((a, b) => b - a);
  return v[Math.ceil(v.length * fracao)] ?? Infinity;
};

const nomeDoArquivo = (nome: string, codigo: string) => `${semAcento(nome).replace(/[^A-Za-z]/g, '') || 'Doador'}_${codigo}.mp4`;

/** Código estável para quem não está no portal (só doação única): 8 caracteres a partir do e-mail. */
function codigoDoEmail(email: string): string {
  let h = 2166136261;
  for (const ch of email) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return `u${h.toString(36).padStart(7, '0').slice(0, 7)}`;
}

/** Fichas por e-mail, da mais antiga para a mais recente. */
function porEmail(fichas: Ficha[]) {
  const m = new Map<string, Ficha[]>();
  for (const f of fichas) m.set(f.email, [...(m.get(f.email) ?? []), f]);
  for (const l of m.values()) l.sort((a, b) => a.criadaEm.localeCompare(b.criadaEm));
  return m;
}

/** 10% mais longe de São José dos Campos (sem contar o DDD 12). */
function marcarMaisLonge<T extends { ddd: number | null; maisLonge: boolean }>(linhas: T[]) {
  const kms = linhas.filter((l) => l.ddd && l.ddd !== 12).map((l) => kmAteSJC(l.ddd!));
  const corte = corteDoTopo(kms);
  for (const l of linhas) l.maisLonge = !!l.ddd && l.ddd !== 12 && kmAteSJC(l.ddd) > corte;
}

/**
 * Mensais. Selos em ordem de prioridade (cada um vira uma tela; o vídeo usa os dois primeiros):
 * 10% mais antigos, 10% que mais contribuem, 25% mais antigos, voltou no ano, reta final (entrou a partir de
 * outubro), primeiro ano. "12 de 12 meses" e "Jogo dos Amigos" já aparecem no calendário e no ingresso.
 */
export function linhasRetrospectiva(visoes: VisaoDoador[], ano: number, fichas: Ficha[] = []): LinhaRetrospectiva[] {
  const fimDoAno = `${ano}-12-31`;
  const alvo = visoes.filter((v) => v.inicio && v.plano && v.inicio <= fimDoAno && !desistiu(v.recuperado));
  const antiguidade = posicoes(alvo.map((v) => ({ id: v.doador.id, inicio: v.inicio! })));
  const corteValor = corteDoTopo(alvo.map((v) => v.valorMensal ?? 0));
  const fichasDe = porEmail(fichas);

  const linhas = alvo.map((v) => {
    const inicio = v.inicio!;
    const pos = antiguidade.get(v.doador.id) ?? 1;
    const doAno = v.cobrancas.filter((c) => c.pago_em && (c.vencimento ?? '').startsWith(String(ano)));
    const mesDa = (c: (typeof doAno)[number]) => Number((c.competencia ?? '').match(/^(\d{2})\//)?.[1] ?? (c.vencimento ?? '').slice(5, 7));
    const meses = [...new Set(doAno.map(mesDa).filter((m) => m >= 1 && m <= 12))].sort((a, b) => a - b);
    const valorDa = (c: (typeof doAno)[number]) => Number(c.valor_pago ?? c.valor ?? v.doacoes.find((d) => d.id === c.doacao_id)?.valor ?? 0);
    const total = Math.round(doAno.reduce((t, c) => t + valorDa(c), 0) * 100) / 100;

    const minhas = [v.doador, ...(v.vinculados ?? [])].flatMap((d) => fichasDe.get((d.email ?? '').trim().toLowerCase()) ?? []);
    const origem = [...v.doacoes].sort((a, b) => (a.criada_em ?? '').localeCompare(b.criada_em ?? ''))[0];
    let campanha = origem?.campanha?.trim() ?? '';
    if (semCampanha(campanha)) campanha = minhas.find((f) => f.pago && !semCampanha(f.campanha))?.campanha ?? '';
    const membro = minhas.find((f) => ehJogo(f.campanha) && f.membro)?.membro ?? '';
    const comecouComUnica = minhas.some((f) => f.pago && f.frequencia === 'unica' && f.criadaEm <= inicio);

    const voltou = !!v.recuperado && !desistiu(v.recuperado) && v.recuperado.recuperado_em.startsWith(String(ano));
    const selos: (Selo | false)[] = [
      pos <= 0.1 && { tipo: 'ranking', pct: 10, texto: 'Entre os 10% doadores mais antigos do CASD' },
      (v.valorMensal ?? 0) > corteValor && { tipo: 'ranking', pct: 10, texto: 'Entre os 10% que mais contribuem com o CASD' },
      pos > 0.1 && pos <= 0.25 && { tipo: 'ranking', pct: 25, texto: 'Entre os 25% doadores mais antigos do CASD' },
      voltou && { tipo: 'voltou', mes: Number(v.recuperado!.recuperado_em.slice(5, 7)), texto: `Voltou para o CASD em ${ano}` },
      inicio >= `${ano}-10-01` && { tipo: 'reta_final', texto: `Chegou na reta final de ${ano}` },
      inicio >= `${ano}-01-01` && inicio < `${ano}-10-01` && { tipo: 'primeiro_ano', texto: 'Primeiro ano com o CASD' },
    ];

    const d = new Date(`${inicio}T12:00:00Z`);
    const nome = primeiroNome(v.doador.nome);
    const codigo = v.doador.id.slice(0, 8);
    return {
      codigo,
      primeiroNome: nome,
      tratamento: (v.rel?.tratamento === 'm' || v.rel?.tratamento === 'f' ? v.rel.tratamento : '') as 'm' | 'f' | '',
      mensalDesde: `${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`,
      anoInicio: d.getUTCFullYear(),
      tempo: textoDoTempo(v.plano!.mesesDeDoacao),
      mesesComDoacao: meses,
      total,
      campanha,
      membro,
      ddd: dddDoTelefone(v.doador.celular) ?? dddDoTelefone(v.doador.telefone) ?? minhas.find((f) => f.ddd)?.ddd ?? null,
      maisLonge: false,
      comecouComUnica,
      selos: selos.filter((s): s is Selo => !!s).slice(0, 2),
      arquivo: nomeDoArquivo(nome, codigo),
    };
  });
  marcarMaisLonge(linhas);
  return linhas.sort((a, b) => a.primeiroNome.localeCompare(b.primeiroNome, 'pt-BR'));
}

/**
 * Doação única no ano, pelo relatório de fichas (pagas). Quem também é mensal fica só na aba Mensais.
 * Selos: 10% que mais doaram no ano e reta final (primeira doação a partir de outubro).
 */
export function linhasPontuais(fichas: Ficha[], visoes: VisaoDoador[], ano: number): LinhaPontual[] {
  const doAno = fichas.filter((f) => f.pago && f.criadaEm.startsWith(String(ano)));
  const mensais = new Set(
    visoes.filter((v) => v.inicio && v.plano && !desistiu(v.recuperado))
      .flatMap((v) => [v.doador, ...(v.vinculados ?? [])].map((d) => (d.email ?? '').trim().toLowerCase())).filter(Boolean),
  );
  const idDoPortal = new Map(visoes.flatMap((v) => [v.doador, ...(v.vinculados ?? [])]).map((d) => [(d.email ?? '').trim().toLowerCase(), d.id]));
  const porCampanha = new Map<string, Set<string>>();
  for (const f of doAno) porCampanha.set(f.campanha, (porCampanha.get(f.campanha) ?? new Set()).add(f.email));

  // Momento de cada doação dentro da campanha: posição na fila de doações (0 = a primeira, 1 = a última).
  const datasDa = new Map<string, string[]>();
  for (const f of doAno) datasDa.set(f.campanha, [...(datasDa.get(f.campanha) ?? []), f.criadaEm]);
  for (const l of datasDa.values()) l.sort();
  const posicaoNa = (campanha: string, data: string) => {
    const l = datasDa.get(campanha) ?? [];
    if (l.length < 2) return null;
    // Empates (mesmo dia) ficam no meio do grupo do dia.
    const antes = l.filter((x) => x < data).length, iguais = l.filter((x) => x === data).length;
    return (antes + (iguais - 1) / 2) / (l.length - 1);
  };
  const ddmm = (iso: string | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
  const janela = (campanha: string) => {
    const l = datasDa.get(campanha) ?? [];
    return { inicio: ddmm(l[Math.floor(l.length * 0.02)]), fim: ddmm(l[Math.max(0, Math.ceil(l.length * 0.98) - 1)]) };
  };

  const grupos = porEmail(doAno.filter((f) => f.frequencia === 'unica' && !mensais.has(f.email)));
  // 15% primeiras doações da campanha = "chegou cedo"; 15% últimas = "reta final da campanha".
  // A reta final do ano (a partir de outubro) só entra quando não há a da campanha.
  const momento = (comCampanha: Ficha | undefined, campanha: string, primeira: Ficha): Selo[] => {
    const f = comCampanha ?? primeira;
    const pos = comCampanha ? posicaoNa(campanha, f.criadaEm) : null;
    if (pos !== null && pos <= 0.15) return [{ tipo: 'cedo', pct: Math.round(pos * 100), texto: `Entre os primeiros a doar no ${campanha}` }];
    if (pos !== null && pos >= 0.85) return [{ tipo: 'fim_campanha', pct: Math.round(pos * 100), texto: `Chegou na reta final do ${campanha}` }];
    return primeira.criadaEm >= `${ano}-10-01` ? [{ tipo: 'reta_final', texto: `Chegou na reta final de ${ano}` }] : [];
  };
  const linhas: (LinhaPontual & { email?: string })[] = [...grupos.entries()].map(([email, lista]) => {
    const primeira = lista[0];
    const nome = lista.find((f) => f.primeiroNome)?.primeiroNome || 'Você';
    const id = idDoPortal.get(email);
    const codigo = id ? id.slice(0, 8) : codigoDoEmail(email);
    const total = Math.round(lista.reduce((t, f) => t + f.valor, 0) * 100) / 100;
    const comCampanha = lista.find((f) => !semCampanha(f.campanha));
    const campanha = (comCampanha ?? primeira).campanha;
    return {
      email,
      codigo,
      primeiroNome: nome,
      tratamento: lista.find((f) => f.tratamento)?.tratamento ?? '',
      mesesComDoacao: [...new Set(lista.map((f) => Number(f.criadaEm.slice(5, 7))))].sort((a, b) => a - b),
      total,
      campanha,
      foraDeCampanha: !comCampanha,
      doadoresCampanha: porCampanha.get(campanha)?.size ?? 0,
      membro: lista.find((f) => f.membro)?.membro ?? '',
      ddd: lista.find((f) => f.ddd)?.ddd ?? null,
      maisLonge: false,
      campanhaInicio: comCampanha ? janela(campanha).inicio : '',
      campanhaFim: comCampanha ? janela(campanha).fim : '',
      selos: momento(comCampanha, campanha, primeira),
      arquivo: nomeDoArquivo(nome, codigo),
    };
  });
  // Por último, a história com o CASD: primeira doação da vida ou "já é de casa" (doou em anos anteriores).
  const anosDe = new Map<string, Set<number>>();
  for (const f of fichas) if (f.pago && f.criadaEm < `${ano}-01-01`) anosDe.set(f.email, (anosDe.get(f.email) ?? new Set()).add(Number(f.criadaEm.slice(0, 4))));
  for (const l of linhas) {
    const anos = [...(anosDe.get(l.email ?? '') ?? [])].filter((a) => a >= 2015).sort();
    if (!anos.length) l.selos.push({ tipo: 'primeiro_ano', texto: 'Primeira doação ao CASD' });
    else l.selos.push({ tipo: 'de_casa', texto: `Doou também em ${anos.length > 1 ? `${anos.slice(0, -1).join(', ')} e ${anos[anos.length - 1]}` : anos[0]}` });
  }
  const corte = corteDoTopo(linhas.map((l) => l.total));
  for (const l of linhas) if (l.total > corte) l.selos.unshift({ tipo: 'ranking', pct: 10, texto: `Entre os 10% que mais doaram ao CASD em ${ano}` });
  for (const l of linhas) l.selos = l.selos.slice(0, 2);
  marcarMaisLonge(linhas);
  for (const l of linhas) delete l.email; // o e-mail não vai para a planilha
  return linhas.sort((a, b) => a.primeiroNome.localeCompare(b.primeiroNome, 'pt-BR'));
}

const simNao = (b: boolean) => (b ? 'sim' : '');
function colunasSelos<T extends LinhaBase>(): Coluna<T>[] {
  return [1, 2].flatMap((n) => [
    { titulo: `Selo ${n}`, largura: 40, valor: (l: T) => l.selos[n - 1]?.texto ?? '' },
    { titulo: `Selo ${n} tipo`, valor: (l: T) => l.selos[n - 1]?.tipo ?? '' },
    { titulo: `Selo ${n} %`, tipo: 'numero' as const, valor: (l: T) => l.selos[n - 1]?.pct ?? '' },
    { titulo: `Selo ${n} mês`, tipo: 'numero' as const, valor: (l: T) => l.selos[n - 1]?.mes ?? '' },
  ]);
}
function colunasComuns<T extends LinhaBase>(): Coluna<T>[] {
  return [
    { titulo: 'Meses com doação', largura: 22, valor: (l) => l.mesesComDoacao.join(',') },
    { titulo: 'Total doado no ano (R$)', tipo: 'moeda', valor: (l) => l.total },
    { titulo: 'Campanha', largura: 26, valor: (l) => l.campanha },
    { titulo: 'Quem te trouxe', largura: 20, valor: (l) => l.membro },
    { titulo: 'DDD', tipo: 'numero', valor: (l) => l.ddd ?? '' },
    { titulo: 'Mais longe', valor: (l) => simNao(l.maisLonge) },
  ];
}
const COLUNAS_MENSAIS: Coluna<LinhaRetrospectiva>[] = [
  { titulo: 'Código', valor: (l) => l.codigo },
  { titulo: 'Primeiro nome', largura: 16, valor: (l) => l.primeiroNome },
  { titulo: 'Tratamento (m/f)', valor: (l) => l.tratamento },
  { titulo: 'Mensal desde', largura: 18, valor: (l) => l.mensalDesde },
  { titulo: 'Ano de início', tipo: 'numero', valor: (l) => l.anoInicio },
  { titulo: 'Tempo com o CASD', largura: 18, valor: (l) => l.tempo },
  ...colunasComuns<LinhaRetrospectiva>(),
  { titulo: 'Começou com doação única', valor: (l) => simNao(l.comecouComUnica) },
  ...colunasSelos<LinhaRetrospectiva>(),
  { titulo: 'Arquivo do vídeo', largura: 24, valor: (l) => l.arquivo },
];
const COLUNAS_PONTUAIS: Coluna<LinhaPontual>[] = [
  { titulo: 'Código', valor: (l) => l.codigo },
  { titulo: 'Primeiro nome', largura: 16, valor: (l) => l.primeiroNome },
  { titulo: 'Tratamento (m/f)', valor: (l) => l.tratamento },
  ...colunasComuns<LinhaPontual>(),
  { titulo: 'Fora de campanha', valor: (l) => simNao(l.foraDeCampanha) },
  { titulo: 'Doadores da campanha', tipo: 'numero', valor: (l) => l.doadoresCampanha },
  { titulo: 'Início da campanha', valor: (l) => l.campanhaInicio },
  { titulo: 'Fim da campanha', valor: (l) => l.campanhaFim },
  ...colunasSelos<LinhaPontual>(),
  { titulo: 'Arquivo do vídeo', largura: 24, valor: (l) => l.arquivo },
];

export function exportarRetrospectiva(visoes: VisaoDoador[], ano: number, fichas: Ficha[] = []): Exportacao {
  const abas: Exportacao['abas'] = [{ aba: 'Mensais', colunas: COLUNAS_MENSAIS, itens: linhasRetrospectiva(visoes, ano, fichas) }];
  if (fichas.length) abas.push({ aba: 'Doação única', colunas: COLUNAS_PONTUAIS, itens: linhasPontuais(fichas, visoes, ano) });
  return { setor: 'doadores', nome: `Retrospectiva ${ano}`, abas };
}
