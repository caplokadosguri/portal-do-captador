// Retrospectiva do ano: os dados que o vídeo personalizado de cada doador usa (script gerar_videos.py).
// Duas abas: "Mensais" (doadores recorrentes, do portal) e "Doação única" (quem doou uma vez no ano,
// do relatório de fichas lido no navegador). Sem e-mail, telefone ou documento na planilha: só o DDD.
import type { Coluna, Exportacao } from './planilha';
import type { VisaoDoador } from './carteira';
import type { Ficha } from './fichas';
import { dddDoTelefone, ESTADO_COM_PREPOSICAO, kmAteSJC, ufDoDDD } from './ddd';
import { desistiu } from './recuperacao';
import { ehCancelada, ehPontual } from './situacao';

export type TipoSelo = 'ranking' | 'voltou' | 'reta_final' | 'primeiro_ano' | 'cedo' | 'fim_campanha' | 'de_casa'
  | 'aniversario' | 'estado_raro';
/** pct: % do ranking, posição na campanha (0–100) ou anos do aniversário. mes: mês da volta. */
export interface Selo { tipo: TipoSelo; texto: string; pct?: number; mes?: number; prio?: number }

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
/** Como a pessoa termina o ano: decide a frase final do vídeo. */
export type SituacaoFinal = 'em dia' | 'inadimplente' | 'parou';
export interface LinhaRetrospectiva extends LinhaBase {
  situacao: SituacaoFinal;
  mensalDesde: string;
  anoInicio: number;
  tempo: string;
  comecouComUnica: boolean;
}
export interface LinhaPontual extends LinhaBase {
  /** 'parou' = era mensal, pagou só 1 mês no ano e parou. */
  situacao: '' | 'parou';
  foraDeCampanha: boolean;
  /** Fora de campanha, mas a doação caiu no período de uma campanha (o vídeo não diz "não tinha campanha"). */
  duranteCampanha: boolean;
  doadoresCampanha: number;
  /** dd/mm do começo e do fim da campanha (sem os 2% de doações mais fora da curva de cada ponta). */
  campanhaInicio: string;
  campanhaFim: string;
  /** Mês em que entrou na campanha (ou da primeira doação, fora de campanha). */
  mesEntrada: number;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function textoDoTempo(meses: number): string {
  const anos = Math.floor(meses / 12), resto = meses % 12;
  if (meses < 1) return 'menos de 1 mês';
  const a = anos ? `${anos} ${anos === 1 ? 'ano' : 'anos'}` : '';
  const m = resto ? `${resto} ${resto === 1 ? 'mês' : 'meses'}` : '';
  return [a, m].filter(Boolean).join(' e ');
}

/** Estado com poucos doadores (até 5, fora SP): "Uma das só 3 pessoas que doaram do Amazonas". */
function adicionarEstadoRaro(linhas: LinhaBase[], prio: (l: LinhaBase) => number) {
  const conta = new Map<string, number>();
  for (const l of linhas) { const uf = ufDoDDD(l.ddd); if (uf) conta.set(uf, (conta.get(uf) ?? 0) + 1); }
  for (const l of linhas) {
    const uf = ufDoDDD(l.ddd), n = uf ? conta.get(uf)! : 0;
    if (!uf || uf === 'sp' || n > 5) continue;
    const estado = ESTADO_COM_PREPOSICAO[uf];
    l.selos.push({ tipo: 'estado_raro', prio: prio(l), pct: n,
      texto: n === 1 ? `A única pessoa que doou ${estado}` : `Uma das só ${n} pessoas que doaram ${estado}` });
  }
}

/** Ordena por prioridade e fica com os dois primeiros. */
function fecharSelos(linhas: LinhaBase[]) {
  for (const l of linhas) l.selos = [...l.selos].sort((a, b) => (a.prio ?? 99) - (b.prio ?? 99)).slice(0, 2).map((x) => { const { prio, ...resto } = x; void prio; return resto; });
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** O que foi digitado no lugar do nome e não é nome (risada, "Pais de…", cidade): o vídeo abre sem nome. */
const NAO_E_NOME = new Set(['pais', 'familia', 'petrolina', 'teste', 'anonimo', 'anonima']);
export function naoENome(p: string): boolean {
  const t = semAcento(p).toLowerCase().replace(/[^a-z]/g, '');
  return !t || NAO_E_NOME.has(t) || /^(?:h+a+){2,}h*$|^(?:a+h+){2,}a*$/.test(t) || /^(rs){2,}r?$/.test(t) || /^k{3,}$/.test(t);
}

/** Primeiro nome com só a inicial maiúscula ("MARIA silva" → "Maria"). Vazio quando não é nome. */
export function primeiroNome(nome: string | null): string {
  const p = (nome ?? '').trim().split(/\s+/)[0] ?? '';
  if (!p || naoENome(p)) return '';
  return p[0].toLocaleUpperCase('pt-BR') + p.slice(1).toLocaleLowerCase('pt-BR');
}

/** Campanhas que não são campanha de verdade (página de doação aberta o ano todo). */
export const semCampanha = (c: string) => !c.trim() || /p[aá]gina inicial|boas.?vindas|^inicial$|^doe( 20\d\d)?$/i.test(c.trim());
const ehJogo = (c: string) => /jogo dos amigos/i.test(c);
/**
 * Nome que o doador conhece. Só Jogo dos Amigos e Adote um Aluno são campanhas para o público; o resto são páginas
 * internas da Trackmob ("Ex-iteanos (Grupos de turma) - Doadores", "Coronavirus - Doadores", "Inscritos Corrida"…)
 * e não aparece no vídeo. "Jogo dos Amigos 2022 - Doadores" → "Jogo dos Amigos 2022".
 */
export function nomePublicoDaCampanha(c: string): string {
  const ano = c.match(/\b(20\d\d)\b/)?.[1];
  const base = /jogo dos amigos/i.test(c) ? 'Jogo dos Amigos' : /adote um aluno/i.test(c) ? 'Adote um Aluno' : '';
  return base && ano ? `${base} ${ano}` : base;
}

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

/**
 * O membro do Jogo dos Amigos é a própria pessoa? Mesmo primeiro nome e o último sobrenome do membro dentro do nome
 * do doador ("Marcos Teixeira" × "Marcos de Lima Teixeira"). Aí o ingresso fica sem "Convite de".
 */
export function membroEhOProprio(membro: string, nomeDoDoador: string): boolean {
  const t = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
  const m = t(membro), d = t(nomeDoDoador);
  return m.length > 0 && d.length > 0 && m[0] === d[0] && d.includes(m[m.length - 1]);
}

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
/** Pagamentos de doações mensais no ano: meses pagos, total e data do primeiro. */
function pagosNoAno(v: VisaoDoador, ano: number) {
  const mensais = new Set(v.doacoes.filter((d) => !ehPontual(d)).map((d) => d.id));
  const doAno = v.cobrancas.filter((c) => c.pago_em && mensais.has(c.doacao_id ?? '') && (c.vencimento ?? '').startsWith(String(ano)));
  const mesDa = (c: (typeof doAno)[number]) => Number((c.competencia ?? '').match(/^(\d{2})\//)?.[1] ?? (c.vencimento ?? '').slice(5, 7));
  const meses = [...new Set(doAno.map(mesDa).filter((m) => m >= 1 && m <= 12))].sort((a, b) => a - b);
  const valorDa = (c: (typeof doAno)[number]) => Number(c.valor_pago ?? c.valor ?? v.doacoes.find((d) => d.id === c.doacao_id)?.valor ?? 0);
  const total = Math.round(doAno.reduce((t, c) => t + valorDa(c), 0) * 100) / 100;
  const primeiro = doAno.map((c) => (c.pago_em ?? '').slice(0, 10)).sort()[0] ?? '';
  return { meses, total, primeiro };
}

/** Doação mensal que ainda roda: nem cancelada/finalizada nem pausada. */
const mensalAtiva = (v: VisaoDoador) => v.doacoes.some((d) => !ehPontual(d) && !ehCancelada(d) && !/paus/i.test(d.status ?? ''));
const ehAlvoMensal = (v: VisaoDoador, ano: number) =>
  !!(v.inicio && v.plano && v.inicio <= `${ano}-12-31` && !desistiu(v.recuperado) && mensalAtiva(v));
/** Era mensal, não tem mais doação mensal ativa e pagou algum mês no ano. */
const parouNoAno = (v: VisaoDoador, ano: number) => !ehAlvoMensal(v, ano) && v.doacoes.some((d) => !ehPontual(d)) && pagosNoAno(v, ano).meses.length > 0;

function mensaisBrutos(visoes: VisaoDoador[], ano: number, fichas: Ficha[] = []): LinhaRetrospectiva[] {
  const alvo = visoes.filter((v) => ehAlvoMensal(v, ano));
  // Quem parou no ano com 2 meses ou mais pagos também ganha o vídeo de mensal (com 1 mês, vai para a doação única).
  const pararam = visoes.filter((v) => parouNoAno(v, ano) && pagosNoAno(v, ano).meses.length >= 2);
  const antiguidade = posicoes(alvo.map((v) => ({ id: v.doador.id, inicio: v.inicio! })));
  const corteValor = corteDoTopo(alvo.map((v) => v.valorMensal ?? 0));
  const fichasDe = porEmail(fichas);

  const linhas = [...alvo, ...pararam].map((v) => {
    const parou = !ehAlvoMensal(v, ano);
    const primeiraMensal = [...v.doacoes].filter((d) => !ehPontual(d)).map((d) => d.criada_em ?? '').filter(Boolean).sort()[0];
    const inicio = v.inicio ?? primeiraMensal ?? `${ano}-01-01`;
    const pos = parou ? 1 : antiguidade.get(v.doador.id) ?? 1;
    const pagos = pagosNoAno(v, ano);
    const meses = [...pagos.meses];
    let total = pagos.total;
    const ultimoDia = pagos.primeiro;
    const ultimoPago = v.cobrancas.filter((c) => c.pago_em).map((c) => c.pago_em!.slice(0, 10)).sort().pop() ?? ultimoDia;

    const minhas = [v.doador, ...(v.vinculados ?? [])].flatMap((d) => fichasDe.get((d.email ?? '').trim().toLowerCase()) ?? []);
    const origem = [...v.doacoes].sort((a, b) => (a.criada_em ?? '').localeCompare(b.criada_em ?? ''))[0];
    let campanha = nomePublicoDaCampanha(origem?.campanha ?? '');
    if (!campanha) campanha = nomePublicoDaCampanha(minhas.find((f) => f.pago && nomePublicoDaCampanha(f.campanha))?.campanha ?? '');
    // Página de campanha de um ano anterior ao início da doação (ex.: "Jogo dos Amigos 2022 - Doadores" para quem
    // começou em 2025): fica só o nome, sem o ano e o que vem depois dele.
    const anoDaCampanha = Number(campanha.match(/\b(20\d\d)\b/)?.[1] ?? 0);
    if (anoDaCampanha && anoDaCampanha < Number(inicio.slice(0, 4))) campanha = campanha.replace(/\s*\b20\d\d\b.*$/, '').trim();
    // Campanha de um ano DEPOIS do início (ex.: doa desde 2023 e aparece "Adote um Aluno 2026"): não foi por ela
    // que a pessoa chegou, então a tela da campanha sai.
    if (anoDaCampanha > Number(inicio.slice(0, 4))) campanha = '';
    // Doações únicas pagas no ano, de quem é mensal: somam no total e acendem o mês no calendário
    // (essas pessoas não ganham também o vídeo de doação única).
    for (const f of minhas) {
      if (!f.pago || f.frequencia !== 'unica' || !f.criadaEm.startsWith(String(ano))) continue;
      total = Math.round((total + f.valor) * 100) / 100;
      const m = Number(f.criadaEm.slice(5, 7));
      if (!meses.includes(m)) meses.push(m);
    }
    meses.sort((a, b) => a - b);
    // Dezembro em aberto: quem está em dia e ainda não teve a cobrança de dezembro paga conta dezembro (o vídeo
    // sai no fim do mês; se a cobrança falhar, a pessoa entra em atraso no portal como sempre).
    const emDia = !parou && !(v.situacao ?? '').startsWith('atraso');
    if (emDia && meses.length && !meses.includes(12) && meses.includes(11) && v.valorMensal) { meses.push(12); total = Math.round((total + v.valorMensal) * 100) / 100; }
    // Quem se indicou a si mesmo (membro com o mesmo nome do doador) não ganha "Convite de".
    const achado = minhas.find((f) => ehJogo(f.campanha) && f.membro)?.membro ?? '';
    const membro = achado && membroEhOProprio(achado, v.doador.nome ?? '') ? '' : achado;
    const comecouComUnica = minhas.some((f) => f.pago && f.frequencia === 'unica' && f.criadaEm <= inicio);
    // Chegada ao CASD: a primeira doação paga, mensal ou única (quem fez uma doação única em 2024 e virou mensal
    // em 2026 não está no "primeiro ano", e quem doou em maio e virou mensal em outubro não "chegou na reta final").
    const chegada = [inicio, ...minhas.filter((f) => f.pago && f.criadaEm).map((f) => f.criadaEm)].sort()[0];

    // "Voltou" só quando houve pausa de verdade: pelo menos 2 meses seguidos sem pagar logo antes do mês da volta,
    // e para quem já doava antes do ano (quem começou no ano fica com "primeiro ano").
    const mesVolta = v.recuperado ? Number(v.recuperado.recuperado_em.slice(5, 7)) : 0;
    const pausa = mesVolta > 2 && !meses.includes(mesVolta - 1) && !meses.includes(mesVolta - 2);
    const voltou = !!v.recuperado && !desistiu(v.recuperado) && v.recuperado.recuperado_em.startsWith(String(ano)) && pausa && inicio < `${ano}-01-01`;
    const anosNoAno = ano - Number(inicio.slice(0, 4));
    const selos: (Selo | false)[] = [
      pos <= 0.1 && { tipo: 'ranking', pct: 10, texto: 'Entre os 10% doadores mais antigos do CASD', prio: 1 },
      !parou && (v.valorMensal ?? 0) > corteValor && { tipo: 'ranking', pct: 10, texto: 'Entre os 10% que mais contribuem com o CASD', prio: 2 },
      pos > 0.1 && pos <= 0.25 && { tipo: 'ranking', pct: 25, texto: 'Entre os 25% doadores mais antigos do CASD', prio: 3 },
      !parou && voltou && { tipo: 'voltou', mes: mesVolta, texto: `Voltou para o CASD em ${ano}`, prio: 4 },
      chegada >= `${ano}-10-01` && { tipo: 'reta_final', texto: `Chegou na reta final de ${ano}`, prio: 5 },
      chegada >= `${ano}-01-01` && chegada < `${ano}-10-01` && { tipo: 'primeiro_ano', texto: 'Primeiro ano com o CASD', prio: 6 },
      // Virou mensal no ano, mas já tinha doado antes (doação única): "Doou também em 2024".
      inicio >= `${ano}-01-01` && chegada < `${ano}-01-01` && ((anos) => ({ tipo: 'de_casa' as const, prio: 7,
        texto: `Doou também em ${anos.length > 1 ? `${anos.slice(0, -1).join(', ')} e ${anos[anos.length - 1]}` : anos[0]}` }))(
        [...new Set(minhas.filter((f) => f.pago && f.criadaEm && f.criadaEm < `${ano}-01-01`).map((f) => Number(f.criadaEm.slice(0, 4))))].filter((a) => a >= 2015).sort()),
      // prio 8: estado raro (depois de juntar todo mundo)
      anosNoAno >= 1 && (!parou || `${ano}${inicio.slice(4, 10)}` <= ultimoPago) && { tipo: 'aniversario', pct: anosNoAno, texto: `Completou ${anosNoAno} ${anosNoAno === 1 ? 'ano' : 'anos'} com o CASD em ${ano}`, prio: 9 },
    ];

    const d = new Date(`${inicio}T12:00:00Z`);
    const nome = primeiroNome(v.doador.nome);
    const codigo = v.doador.id.slice(0, 8);
    // Em atraso no portal, mas pagou novembro ou dezembro em alguma doação mensal: segue doando, termina "em dia".
    const pagouNoFim = meses.includes(11) || meses.includes(12);
    const situacao: SituacaoFinal = parou ? 'parou' : (v.situacao ?? '').startsWith('atraso') && !pagouNoFim ? 'inadimplente' : 'em dia';
    return {
      situacao,
      codigo,
      primeiroNome: nome,
      tratamento: (v.rel?.tratamento === 'm' || v.rel?.tratamento === 'f' ? v.rel.tratamento : '') as 'm' | 'f' | '',
      mensalDesde: `${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`,
      anoInicio: d.getUTCFullYear(),
      tempo: v.plano ? textoDoTempo(v.plano.mesesDeDoacao) : '',
      mesesComDoacao: meses,
      total,
      campanha,
      membro,
      ddd: dddDoTelefone(v.doador.celular) ?? dddDoTelefone(v.doador.telefone) ?? minhas.find((f) => f.ddd)?.ddd ?? null,
      maisLonge: false,
      comecouComUnica,
      selos: selos.filter((s): s is Selo => !!s),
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
function pontuaisBrutos(fichas: Ficha[], visoes: VisaoDoador[], ano: number): LinhaPontual[] {
  const doAno = fichas.filter((f) => f.pago && f.criadaEm.startsWith(String(ano)));
  const mensais = new Set(
    visoes.filter((v) => ehAlvoMensal(v, ano) || (parouNoAno(v, ano) && pagosNoAno(v, ano).meses.length >= 2))
      .flatMap((v) => [v.doador, ...(v.vinculados ?? [])].map((d) => (d.email ?? '').trim().toLowerCase())).filter(Boolean),
  );
  const idDoPortal = new Map<string, string>(visoes.flatMap((v) => [v.doador, ...(v.vinculados ?? [])]).map((d) => [(d.email ?? '').trim().toLowerCase(), d.id]));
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

  // Quem era mensal e parou depois de pagar só 1 mês no ano entra aqui, como uma doação única daquele mês.
  const fichasDe = porEmail(fichas);
  const pararam = new Set<string>();
  const extras: Ficha[] = visoes.filter((v) => parouNoAno(v, ano) && pagosNoAno(v, ano).meses.length === 1).map((v) => {
    const email = (v.doador.email ?? '').trim().toLowerCase() || `portal:${v.doador.id}`;
    pararam.add(email);
    idDoPortal.set(email, v.doador.id);
    const { total, primeiro } = pagosNoAno(v, ano);
    const minhas = fichasDe.get(email) ?? [];
    const origem = [...v.doacoes].filter((d) => !ehPontual(d)).sort((a, b) => (a.criada_em ?? '').localeCompare(b.criada_em ?? ''))[0];
    const campanha = !semCampanha(origem?.campanha ?? '') ? origem!.campanha!.trim() : minhas.find((f) => f.pago && !semCampanha(f.campanha))?.campanha ?? 'Doe ' + ano;
    return {
      email, nome: v.doador.nome ?? '', telefone: '', primeiroNome: primeiroNome(v.doador.nome),
      tratamento: v.rel?.tratamento === 'm' || v.rel?.tratamento === 'f' ? v.rel.tratamento : minhas.find((f) => f.tratamento)?.tratamento ?? '',
      ddd: dddDoTelefone(v.doador.celular) ?? dddDoTelefone(v.doador.telefone) ?? minhas.find((f) => f.ddd)?.ddd ?? null,
      campanha, valor: total, frequencia: 'unica', pago: true, criadaEm: primeiro, membro: minhas.find((f) => ehJogo(f.campanha) && f.membro)?.membro ?? '',
    };
  });

  const grupos = porEmail([...doAno.filter((f) => f.frequencia === 'unica' && !mensais.has(f.email)), ...extras]);
  // 15% primeiras doações da campanha = "chegou cedo"; 15% últimas = "reta final da campanha".
  // A reta final do ano (a partir de outubro) só entra quando não há a da campanha.
  const momento = (comCampanha: Ficha | undefined, campanha: string, primeira: Ficha): Selo[] => {
    const f = comCampanha ?? primeira;
    const pos = comCampanha ? posicaoNa(campanha, f.criadaEm) : null;
    if (pos !== null && pos <= 0.15) return [{ tipo: 'cedo', pct: Math.round(pos * 100), texto: `Entre os primeiros a doar no ${nomePublicoDaCampanha(campanha)}`, prio: 3 }];
    if (pos !== null && pos >= 0.85) return [{ tipo: 'fim_campanha', pct: Math.round(pos * 100), texto: `Chegou na reta final do ${nomePublicoDaCampanha(campanha)}`, prio: 3 }];
    return primeira.criadaEm >= `${ano}-10-01` ? [{ tipo: 'reta_final', texto: `Chegou na reta final de ${ano}`, prio: 4 }] : [];
  };
  // Períodos das campanhas de verdade do ano (Jogo dos Amigos e Adote um Aluno de ${ano}), pelas datas das doações.
  const periodos = [...datasDa.entries()].filter(([c]) => nomePublicoDaCampanha(c).endsWith(String(ano)) && (datasDa.get(c)?.length ?? 0) >= 10)
    .map(([, l]) => [l[Math.floor(l.length * 0.02)], l[Math.max(0, Math.ceil(l.length * 0.98) - 1)]]);
  const dentroDeCampanha = (data: string) => periodos.some(([a, b]) => data >= a && data <= b);
  const somarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const noPeriodoDaPropria = (f: Ficha) => {
    const ehDoAno = nomePublicoDaCampanha(f.campanha).endsWith(String(ano));
    const l = datasDa.get(f.campanha) ?? [];
    // Página de outro ano: só conta se a doação caiu no período de uma campanha do ano. Campanha do ano com poucas
    // doações não tem período confiável: conta.
    if (!ehDoAno) return dentroDeCampanha(f.criadaEm);
    if (l.length < 10) return true;
    return f.criadaEm >= somarDias(l[Math.floor(l.length * 0.02)], -7) && f.criadaEm <= somarDias(l[Math.max(0, Math.ceil(l.length * 0.98) - 1)], 7);
  };
  // Anos anteriores com doação, pelo portal (doações criadas antes do ano), para quem está no portal.
  const visaoPorId = new Map(visoes.map((v) => [v.doador.id, v]));
  const visaoDoEmail = new Map(visoes.flatMap((v) => [v.doador, ...(v.vinculados ?? [])].map((d) => [(d.email ?? '').trim().toLowerCase(), v] as const)).filter(([e]) => e));
  const linhas: (LinhaPontual & { email?: string; paginaAntiga?: boolean })[] = [...grupos.entries()].map(([email, lista]) => {
    const primeira = lista[0];
    // Nome mais repetido nas fichas da pessoa (uma ficha com apelido não ganha das outras); vazio se não é nome.
    const contagem = new Map<string, number>();
    for (const f of lista) if (f.primeiroNome) contagem.set(f.primeiroNome, (contagem.get(f.primeiroNome) ?? 0) + 1);
    const maisComum = [...contagem].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    const nome = naoENome(maisComum) ? '' : maisComum;
    const id = idDoPortal.get(email);
    const codigo = id ? id.slice(0, 8) : codigoDoEmail(email);
    const total = Math.round(lista.reduce((t, f) => t + f.valor, 0) * 100) / 100;
    // Ficha de campanha que conta: a do período da campanha (página usada meses antes ou depois não conta; página de
    // ano anterior, sem período no ano, conta sem o ano).
    const valeCampanha = (f: Ficha) => !!nomePublicoDaCampanha(f.campanha) && noPeriodoDaPropria(f);
    const comCampanha = lista.find((f) => valeCampanha(f) && nomePublicoDaCampanha(f.campanha).endsWith(String(ano))) ?? lista.find(valeCampanha);
    const campanhaBruta = (comCampanha ?? primeira).campanha;
    // Página de campanha de um ano anterior usada em ${ano} ("Jogo dos Amigos 2025" em uma doação de ${ano}): fica o
    // nome sem o ano, e a contagem de quem doou por ela não aparece (não é a campanha do ano).
    const paginaAntiga = Number(nomePublicoDaCampanha(campanhaBruta).match(/\b(20\d\d)\b/)?.[1] ?? ano) < ano;
    const campanha = !comCampanha ? '' : paginaAntiga ? nomePublicoDaCampanha(campanhaBruta).replace(/\s*\b20\d\d\b.*$/, '').trim() : nomePublicoDaCampanha(campanhaBruta);
    return {
      email,
      situacao: pararam.has(email) ? 'parou' as const : '' as const,
      codigo,
      primeiroNome: nome,
      tratamento: lista.find((f) => f.tratamento)?.tratamento ?? '',
      mesesComDoacao: [...new Set(lista.map((f) => Number(f.criadaEm.slice(5, 7))))].sort((a, b) => a - b),
      mesEntrada: Number((comCampanha ?? primeira).criadaEm.slice(5, 7)),
      total,
      campanha,
      foraDeCampanha: !comCampanha,
      duranteCampanha: !comCampanha && lista.some((f) => dentroDeCampanha(f.criadaEm)),
      paginaAntiga,
      doadoresCampanha: paginaAntiga ? 0 : porCampanha.get(campanhaBruta)?.size ?? 0,
      membro: ((m) => (m && membroEhOProprio(m, lista.find((f) => f.nome)?.nome ?? nome) ? '' : m))(lista.find((f) => f.membro)?.membro ?? ''),
      ddd: lista.find((f) => f.ddd)?.ddd ?? null,
      maisLonge: false,
      campanhaInicio: comCampanha ? janela(campanhaBruta).inicio : '',
      campanhaFim: comCampanha ? janela(campanhaBruta).fim : '',
      selos: momento(paginaAntiga ? undefined : comCampanha, campanhaBruta, primeira),
      arquivo: nomeDoArquivo(nome, codigo),
    };
  });
  // Por último, a história com o CASD: primeira doação da vida ou "já é de casa" (doou em anos anteriores).
  const anosDe = new Map<string, Set<number>>();
  for (const f of fichas) if (f.pago && f.criadaEm < `${ano}-01-01`) anosDe.set(f.email, (anosDe.get(f.email) ?? new Set()).add(Number(f.criadaEm.slice(0, 4))));
  for (const l of linhas) {
    const v = visaoDoEmail.get(l.email ?? '') ?? visaoPorId.get(idDoPortal.get(l.email ?? '') ?? '');
    for (const d of v?.doacoes ?? []) {
      const a = Number((d.criada_em ?? '').slice(0, 4));
      if (a && a < ano) anosDe.set(l.email ?? '', (anosDe.get(l.email ?? '') ?? new Set()).add(a));
    }
  }
  for (const l of linhas) {
    const anos = [...(anosDe.get(l.email ?? '') ?? [])].filter((a) => a >= 2015).sort();
    if (!anos.length) l.selos.push({ tipo: 'primeiro_ano', texto: 'Primeira doação ao CASD', prio: 7 });
    else l.selos.push({ tipo: 'de_casa', prio: 7, texto: `Doou também em ${anos.length > 1 ? `${anos.slice(0, -1).join(', ')} e ${anos[anos.length - 1]}` : anos[0]}` });
  }
  const corte = corteDoTopo(linhas.map((l) => l.total));
  for (const l of linhas) if (l.total > corte) l.selos.push({ tipo: 'ranking', pct: 10, texto: `Entre os 10% que mais doaram em doações únicas em ${ano}`, prio: 1 });
  // Doou mais do que a maioria (acima da metade) na mesma campanha, quando já não está nos 10% do ano.
  const porCamp = new Map<string, number[]>();
  for (const l of linhas) if (!l.foraDeCampanha && !l.paginaAntiga) porCamp.set(l.campanha, [...(porCamp.get(l.campanha) ?? []), l.total]);
  const cortes = new Map([...porCamp].map(([c, v]) => [c, corteDoTopo(v, 0.5)]));
  for (const l of linhas) {
    if (l.foraDeCampanha || l.paginaAntiga || l.total > corte || (porCamp.get(l.campanha)?.length ?? 0) < 8) continue;
    if (l.total > (cortes.get(l.campanha) ?? Infinity)) l.selos.push({ tipo: 'ranking', pct: 50, texto: `Doou mais do que a maioria no ${l.campanha}`, prio: 2 });
  }
  marcarMaisLonge(linhas);
  // O e-mail fica só na memória (para a lista de envio achar o telefone nas fichas): nenhuma coluna o escreve.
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
  { titulo: 'Situação', valor: (l) => l.situacao },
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
  { titulo: 'Situação', valor: (l) => l.situacao },
  ...colunasComuns<LinhaPontual>(),
  { titulo: 'Fora de campanha', valor: (l) => simNao(l.foraDeCampanha) },
  { titulo: 'Doou durante campanha', valor: (l) => simNao(l.duranteCampanha) },
  { titulo: 'Mês de entrada', tipo: 'numero', valor: (l) => l.mesEntrada },
  { titulo: 'Doadores da campanha', tipo: 'numero', valor: (l) => l.doadoresCampanha },
  { titulo: 'Início da campanha', valor: (l) => l.campanhaInicio },
  { titulo: 'Fim da campanha', valor: (l) => l.campanhaFim },
  ...colunasSelos<LinhaPontual>(),
  { titulo: 'Arquivo do vídeo', largura: 24, valor: (l) => l.arquivo },
];

/** As duas abas com os selos fechados (o estado raro conta mensais e doação única juntos). */
export function retrospectivaCompleta(visoes: VisaoDoador[], ano: number, fichas: Ficha[] = []) {
  const mensais = mensaisBrutos(visoes, ano, fichas);
  const pontuais = pontuaisBrutos(fichas, visoes, ano);
  adicionarEstadoRaro([...mensais, ...pontuais], (l) => ('foraDeCampanha' in l ? 6 : 8));
  fecharSelos(mensais);
  fecharSelos(pontuais);
  return { mensais, pontuais };
}
export const linhasRetrospectiva = (visoes: VisaoDoador[], ano: number, fichas: Ficha[] = []) => retrospectivaCompleta(visoes, ano, fichas).mensais;
export const linhasPontuais = (fichas: Ficha[], visoes: VisaoDoador[], ano: number) => retrospectivaCompleta(visoes.length ? visoes : [], ano, fichas).pontuais;

export function exportarRetrospectiva(visoes: VisaoDoador[], ano: number, fichas: Ficha[] = []): Exportacao {
  const { mensais, pontuais } = retrospectivaCompleta(visoes, ano, fichas);
  const abas: Exportacao['abas'] = [{ aba: 'Mensais', colunas: COLUNAS_MENSAIS, itens: mensais }];
  if (pontuais.length) abas.push({ aba: 'Doação única', colunas: COLUNAS_PONTUAIS, itens: pontuais });
  return { setor: 'doadores', nome: `Retrospectiva ${ano}`, abas };
}
