'use client';

// Junta o espelho da Trackmob com o relacionamento do portal e monta a visão de cada doador.

import type { Variacoes } from './mensagens';
import { buscarTudo, supabase } from './supabase/cliente';
import { DIAS_CADASTRO_RECENTE, MAX_CONVITES_PONTUAL, VALOR_ALTO_PONTUAL } from './plano';
import {
  brindeDevido, Cobranca, Doacao, doacaoPrincipal, ehCancelada, ehPontual, inicioDoAtraso, motivoFalha, MotivoFalha,
  marcoDoPlano, MarcoDoPlano, mesesEmAtraso, PontoDoPlano, pontoDoPlano, pontualConcluida, Situacao, situacao,
} from './situacao';
import { diasAteAniversario } from './aniversario';
import { desistiu, recuperacaoAtual, voltouAPagar, type Recuperacao } from './recuperacao';
import { diasEntre, hojeIso, somarMeses } from './texto';

export interface Doador {
  id: string;
  nome: string | null;
  email: string | null;
  celular: string | null;
  /** Segundo número da Trackmob (campo "Telefone"). */
  telefone?: string | null;
  aceita_email: boolean | null;
  aceita_ligacao: boolean | null;
  aceita_sms: boolean | null;
  aceita_whatsapp: boolean | null;
  aceita_cartas: boolean | null;
  aceita_mala_direta: boolean | null;
  nascimento_dia?: number | null;
  nascimento_mes?: number | null;
  /** Há endereço na Trackmob (o endereço em si não vem para o portal). */
  tem_endereco?: boolean | null;
  /** Data do cadastro na Trackmob (relatório de doadores). */
  cadastrado_em?: string | null;
}

export interface Relacionamento {
  doador_id: string;
  responsavel: string | null;
  proximo_contato: string | null;
  status_conversa: string | null;
  anotacoes: string | null;
  /** Tratamento escolhido na ficha: 'm' ou 'f'. */
  tratamento?: string | null;
  /** Doador do ITA (conferido na Wikita), com turma e apelido. */
  iteano?: boolean | null;
  turma_ita?: string | null;
  apelido_ita?: string | null;
}

export interface Brinde { id: string; doador_id: string; checkpoint: string; item: string | null; status: string }
export interface Pontual { doador_id: string; status: string; convites: number }
export interface ParteMensagem { rotulo: string; texto: string }
export interface Modelo { chave: string; titulo: string; texto: string; partes?: ParteMensagem[]; ordem?: number; variacoes?: Variacoes | null }

export interface VisaoDoador {
  doador: Doador;
  doacoes: Doacao[];
  principal: Doacao | null;
  cobrancas: Cobranca[];
  situacao: Situacao;
  mesesAtraso: number | null;
  /** Vencimento da primeira cobrança não paga da sequência atual. */
  atrasoDesde: string | null;
  falha: { motivo: MotivoFalha; mensagem: string | null } | null;
  plano: PontoDoPlano | null;
  /** Marco do plano que pede ação: atrasado, hoje ou nos próximos dias. */
  marco: MarcoDoPlano | null;
  brindeDevido: { chave: string; nome: string } | null;
  brinde: Brinde | null;
  rel: Relacionamento | null;
  pontual: Pontual | null;
  virouMensal: boolean;
  valorAlto: boolean;
  /** Recuperações marcadas (inadimplente que voltou a doar), da mais recente para a mais antiga. */
  recuperacoes: Recuperacao[];
  /** A que vale agora: tira o doador das fileiras de atraso até uma nova inadimplência. */
  recuperado: Recuperacao | null;
  /** Data do último contato de cobrança registrado. */
  ultimaCobranca: string | null;
  /** Outros cadastros da mesma pessoa na Trackmob, vinculados na ficha (lidos junto com este). */
  vinculados: Doador[];
  /** Início do plano: a doação recorrente ativa mais antiga. */
  inicio: string | null;
  /** Doações recorrentes ativas (pode haver mais de uma no mesmo cadastro). */
  mensais: Doacao[];
  /** Soma das doações recorrentes ativas por mês. */
  valorMensal: number | null;
  /** Primeira doação que existiu de fato (pode ser anterior a uma pausa). */
  primeiraDoacao: string | null;
  /** Datas das mensagens do plano enviadas (todas, em ordem). */
  mensagensDoPlano: string[];
  /** Datas de marcos com lembrete dispensado. */
  dispensados: string[];
}

export interface Vinculo { doador_id: string; principal_id: string }

/**
 * Cadastros da mesma pessoa: o secundário é lido como se fosse o principal (doações, cobranças,
 * contatos). Segue cadeias (A -> B -> C) até o principal final.
 */
export function juntarCadastros(doadores: Doador[], vinculos: Vinculo[]) {
  const pai = new Map(vinculos.map((v) => [v.doador_id, v.principal_id]));
  const principalDe = (id: string) => {
    let atual = id;
    for (let i = 0; i < 10 && pai.has(atual); i++) atual = pai.get(atual)!;
    return atual;
  };
  const existentes = new Set(doadores.map((d) => d.id));
  const vinculadosDe = new Map<string, Doador[]>();
  const visiveis: Doador[] = [];
  for (const d of doadores) {
    const p = principalDe(d.id);
    if (p !== d.id && existentes.has(p)) vinculadosDe.set(p, [...(vinculadosDe.get(p) ?? []), d]);
    else visiveis.push(d);
  }
  // Sem número no principal, usa o de um cadastro vinculado.
  const comNumeros = visiveis.map((d) => {
    const outros = vinculadosDe.get(d.id) ?? [];
    if (!outros.length) return d;
    return {
      ...d,
      celular: d.celular ?? outros.find((o) => o.celular)?.celular ?? null,
      telefone: d.telefone ?? outros.find((o) => o.telefone)?.telefone ?? null,
    };
  });
  return { principalDe, doadores: comNumeros, vinculadosDe };
}

/**
 * Pausa máxima entre o fim de uma doação recorrente e o começo da seguinte para o tempo
 * de doação continuar contando (pedido do Rafael, 01/12: doação antiga parada poucos meses
 * antes da nova = doador contínuo, os tempos emendam). Pausa maior recomeça o plano.
 */
export const PAUSA_MAXIMA_DIAS = 183;

/** Último pagamento conhecido de uma doação (doação que nunca foi paga não emenda nada). */
function fimDaDoacao(d: Doacao, cobrancas: Pick<Cobranca, 'doacao_id' | 'pago_em'>[]): string | null {
  const pagos = cobrancas.filter((c) => c.doacao_id === d.id && c.pago_em).map((c) => c.pago_em!.slice(0, 10));
  return ([d.ultima_cobranca_paga?.slice(0, 10), ...pagos].filter(Boolean) as string[]).sort().at(-1) ?? null;
}

/**
 * Começo no plano: a doação recorrente ativa mais antiga, emendada com as recorrentes anteriores
 * que pararam (ou ainda pagavam) até PAUSA_MAXIMA_DIAS antes de a seguinte começar.
 */
export function inicioDoPlano(
  doacoes: Doacao[], principal: Doacao | null, cobrancas: Pick<Cobranca, 'doacao_id' | 'pago_em'>[] = [],
): string | null {
  const recorrentes = doacoes.filter((d) => !ehPontual(d) && d.criada_em);
  const ativas = recorrentes.filter((d) => !ehCancelada(d)).map((d) => d.criada_em!.slice(0, 10)).sort();
  let inicio = ativas[0] ?? principal?.criada_em?.slice(0, 10) ?? null;
  if (!inicio) return null;
  const anteriores = recorrentes.filter((d) => ehCancelada(d));
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const d of anteriores) {
      const criada = d.criada_em!.slice(0, 10);
      const fim = fimDaDoacao(d, cobrancas);
      if (criada < inicio! && fim && diasEntre(fim, inicio!) <= PAUSA_MAXIMA_DIAS) {
        inicio = criada;
        mudou = true;
      }
    }
  }
  return inicio;
}

export interface Carteira {
  hoje: string;
  /** Data da importação mais recente das cobranças (o quão atuais são os dados de pagamento). */
  dadosDe: string | null;
  visoes: VisaoDoador[];
  modelos: Modelo[];
}

export async function carregarCarteira(): Promise<Carteira> {
  const sb = supabase();
  const hoje = hojeIso();
  const desde = somarMeses(hoje, -14);
  const [todosDoadores, doacoes, cobrancas, rels, brindes, pontuais, modelos, mensagensDoPlano, dispensas, recuperacoes, contatosDeCobranca, vinculos] = await Promise.all([
    buscarTudo<Doador>((a, b) => sb.from('doadores').select('*').order('id').range(a, b)),
    buscarTudo<Doacao>((a, b) => sb.from('doacoes').select('*').order('id').range(a, b)),
    buscarTudo<Cobranca>((a, b) => sb.from('cobrancas').select('id,doacao_id,doador_id,competencia,vencimento,pago_em,status,mensagem_erro,importado_em,valor,valor_pago').gte('vencimento', desde).order('id').range(a, b)),
    buscarTudo<Relacionamento>((a, b) => sb.from('relacionamento').select('*').order('doador_id').range(a, b)),
    buscarTudo<Brinde>((a, b) => sb.from('brindes').select('*').order('id').range(a, b)),
    buscarTudo<Pontual>((a, b) => sb.from('trilha_pontual').select('*').order('doador_id').range(a, b)),
    buscarTudo<Modelo>((a, b) => sb.from('modelos_mensagem').select('*').order('ordem').order('chave').range(a, b)),
    // Mensagens do plano recentes: marco com mensagem enviada sai da fileira de checkpoints.
    buscarTudo<{ doador_id: string; criado_em: string }>((a, b) =>
      sb.from('contatos').select('doador_id,criado_em').eq('motivo', 'plano').order('criado_em').range(a, b)),
    // Lembretes de marco dispensados sem registrar contato.
    buscarTudo<{ doador_id: string; data_marco: string }>((a, b) =>
      sb.from('marcos_dispensados').select('doador_id,data_marco').order('doador_id').order('data_marco').range(a, b)),
    // Sem a tabela (migração 0019 ainda não aplicada), segue sem recuperações em vez de quebrar a tela.
    buscarTudo<Recuperacao>((a, b) => sb.from('recuperacoes').select('*').order('recuperado_em', { ascending: false }).order('id').range(a, b)).catch(() => [] as Recuperacao[]),
    // Contatos de cobrança recentes: quem voltou a pagar depois deles pede confirmação da recuperação.
    buscarTudo<{ doador_id: string; criado_em: string }>((a, b) =>
      sb.from('contatos').select('doador_id,criado_em').eq('motivo', 'cobranca').gte('criado_em', somarMeses(hoje, -6)).order('criado_em').range(a, b)),
    buscarTudo<Vinculo>((a, b) => sb.from('mesma_pessoa').select('doador_id,principal_id').order('doador_id').range(a, b)).catch(() => [] as Vinculo[]),
  ]);
  // Mesma pessoa com dois cadastros: tudo do secundário passa a contar no principal.
  const { principalDe, doadores, vinculadosDe } = juntarCadastros(todosDoadores, vinculos);
  const noPrincipal = <T extends { doador_id: string | null }>(lista: T[]) =>
    lista.map((x) => (x.doador_id && principalDe(x.doador_id) !== x.doador_id ? { ...x, doador_id: principalDe(x.doador_id) } : x));
  const ultimaCobrancaDe = new Map<string, string>();
  for (const c of noPrincipal(contatosDeCobranca)) ultimaCobrancaDe.set(c.doador_id, c.criado_em); // em ordem: fica a mais recente
  const dispensadosDe = new Map<string, Set<string>>();
  for (const d of noPrincipal(dispensas)) dispensadosDe.set(d.doador_id, (dispensadosDe.get(d.doador_id) ?? new Set()).add(d.data_marco));
  const ultimaDoPlano = new Map<string, string>();
  const mensagensDoPlanoDe = new Map<string, string[]>();
  for (const m of noPrincipal(mensagensDoPlano)) {
    ultimaDoPlano.set(m.doador_id, m.criado_em); // em ordem: fica a mais recente
    mensagensDoPlanoDe.set(m.doador_id, [...(mensagensDoPlanoDe.get(m.doador_id) ?? []), m.criado_em]);
  }

  const porDoador = <T extends { doador_id: string | null }>(lista: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of lista) if (x.doador_id) m.set(x.doador_id, [...(m.get(x.doador_id) ?? []), x]);
    return m;
  };
  const doacoesDe = porDoador(noPrincipal(doacoes));
  const cobrancasDe = porDoador(noPrincipal(cobrancas));
  const relDe = new Map(rels.map((r) => [r.doador_id, r]));
  const pontualDe = new Map(pontuais.map((p) => [p.doador_id, p]));
  const recuperacoesDe = porDoador(noPrincipal(recuperacoes));

  const visoes = doadores.map((doador): VisaoDoador => {
    const dd = doacoesDe.get(doador.id) ?? [];
    const cc = cobrancasDe.get(doador.id) ?? [];
    const principal = doacaoPrincipal(dd);
    const sit = situacao(principal, cc, hoje);
    const recorrenteAtiva = !!principal && !ehPontual(principal) && !ehCancelada(principal);
    const inicio = recorrenteAtiva ? inicioDoPlano(dd, principal, cc) : null;
    const plano = inicio ? pontoDoPlano(inicio, hoje) : null;
    const devido = inicio ? brindeDevido(inicio, hoje) : null;
    const marco = inicio ? marcoDoPlano(inicio, hoje, ultimaDoPlano.get(doador.id) ?? null, dispensadosDe.get(doador.id)) : null;
    const pontuais = dd.filter(pontualConcluida);
    const atrasoDesde = principal && sit.startsWith('atraso') ? inicioDoAtraso(principal, cc, hoje) : null;
    const recs = recuperacoesDe.get(doador.id) ?? [];
    const mensais = dd.filter((d) => !ehPontual(d) && !ehCancelada(d)).sort((a, b) => (a.criada_em ?? '').localeCompare(b.criada_em ?? ''));
    const existiram = dd.filter((d) => (!ehPontual(d) || pontualConcluida(d)) && d.criada_em).map((d) => d.criada_em!).sort();
    return {
      doador,
      doacoes: dd,
      principal,
      cobrancas: cc,
      situacao: sit,
      mesesAtraso: principal && recorrenteAtiva ? mesesEmAtraso(principal, cc, hoje) : null,
      atrasoDesde,
      falha: principal && sit.startsWith('atraso') ? motivoFalha(cc, principal.id) : null,
      plano,
      marco,
      brindeDevido: devido ? { chave: devido.chave, nome: devido.nome } : null,
      brinde: devido ? brindes.find((b) => b.doador_id === doador.id && b.checkpoint === devido.chave) ?? null : null,
      rel: relDe.get(doador.id) ?? null,
      pontual: pontualDe.get(doador.id) ?? null,
      virouMensal: pontuais.length > 0 && recorrenteAtiva,
      valorAlto: pontuais.some((p) => (p.valor ?? 0) >= VALOR_ALTO_PONTUAL),
      recuperacoes: recs,
      recuperado: recuperacaoAtual(recs, atrasoDesde),
      ultimaCobranca: ultimaCobrancaDe.get(doador.id) ?? null,
      vinculados: vinculadosDe.get(doador.id) ?? [],
      inicio,
      mensais,
      valorMensal: mensais.length ? mensais.reduce((t, d) => t + Number(d.valor ?? 0), 0) : null,
      primeiraDoacao: existiram[0] ?? null,
      mensagensDoPlano: mensagensDoPlanoDe.get(doador.id) ?? [],
      dispensados: [...(dispensadosDe.get(doador.id) ?? [])],
    };
  });

  const dadosDe = cobrancas.reduce<string | null>((m, c) => (c.importado_em && (!m || c.importado_em > m) ? c.importado_em : m), null);
  return { hoje, visoes, modelos, dadosDe: dadosDe ? dadosDe.slice(0, 10) : null };
}

export interface Fileira {
  chave: string;
  titulo: string;
  itens: VisaoDoador[];
}

/** As fileiras da tela do perfil Doadores. */
export function montarFileiras(c: Carteira): Fileira[] {
  const { visoes, hoje } = c;
  const nome = (v: VisaoDoador) => v.doador.nome ?? '';
  const porNome = (a: VisaoDoador, b: VisaoDoador) => nome(a).localeCompare(nome(b), 'pt-BR');
  // Cada fileira em ordem de data (sem data vai para o fim; empate, por nome).
  const porData = (l: VisaoDoador[], data: (v: VisaoDoador) => string | null | undefined, recentesPrimeiro = false) =>
    [...l].sort((a, b) => {
      const da = data(a) ?? null, db = data(b) ?? null;
      if (da === db) return porNome(a, b);
      if (da === null) return 1;
      if (db === null) return -1;
      return recentesPrimeiro ? db.localeCompare(da) : da.localeCompare(db);
    });
  /** Data do marco do plano: o já alcançado com brinde pendente, senão o próximo. */
  const dataDoMarco = (v: VisaoDoador) =>
    v.marco?.data ??
    (v.brindeDevido && v.brinde?.status !== 'entregue' && v.plano?.atual && v.principal?.criada_em
      ? somarMeses(v.principal.criada_em, v.plano.atual.meses)
      : v.plano?.dataProximo);
  const ultimaPontual = (v: VisaoDoador) =>
    v.doacoes.filter(pontualConcluida).map((d) => d.criada_em).filter((d): d is string => !!d).sort().at(-1) ?? null;

  // Inadimplente marcado como recuperado sai das pendências de cobrança (até uma nova inadimplência).
  const emAtraso = (v: VisaoDoador, s: string) => v.situacao === s && !v.recuperado;
  // Pediu para parar de doar: fora de todas as fileiras de ação (segue na busca e, cancelado na Trackmob, em Cancelados).
  const ativo = (v: VisaoDoador) => !desistiu(v.recuperado);
  const atencao = visoes.filter(
    (v) =>
      ativo(v) &&
      !(v.recuperado && v.situacao.startsWith('atraso')) &&
      ((v.rel?.proximo_contato && v.rel.proximo_contato <= hoje) ||
      v.rel?.status_conversa === 'nova_mensagem' ||
      v.rel?.status_conversa === 'contato_humano'),
  );
  const voltaram = visoes.filter((v) => voltouAPagar(v, hoje));
  const checkpoints = visoes.filter(
    // Inadimplente no marco também entra (01/12, Rafael: parabenizar lembra o doador de pagar).
    (v) => ativo(v) && (v.situacao === 'em_dia' || v.situacao.startsWith('atraso')) &&
      (!!v.marco || (v.situacao === 'em_dia' && v.brindeDevido && (!v.brinde || v.brinde.status !== 'entregue'))),
  );
  const pontuais = visoes.filter(
    (v) =>
      ativo(v) &&
      v.situacao === 'pontual' &&
      !v.virouMensal &&
      !['virou_mensal', 'sem_resposta'].includes(v.pontual?.status ?? '') &&
      (v.pontual?.convites ?? 0) < MAX_CONVITES_PONTUAL,
  );

  // Aniversário nos próximos 7 dias: doadores (não cadastros sem doação) que aceitaram WhatsApp ou e-mail.
  const aniversariantes = visoes
    .map((v) => ({ v, dias: diasAteAniversario(v.doador.nascimento_dia ?? null, v.doador.nascimento_mes ?? null, hoje) }))
    .filter(({ v, dias }) => ativo(v) && dias !== null && dias <= 6 && v.situacao !== 'cancelado' && v.situacao !== 'sem_doacao' && (v.doador.aceita_whatsapp || v.doador.aceita_email))
    .sort((a, b) => a.dias! - b.dias! || porNome(a.v, b.v))
    .map(({ v }) => v);

  // Cadastros sem doação dos últimos 6 meses que aceitaram contato: convite para a 1ª doação.
  // Sai da fileira quando o acompanhamento é marcado como "Resolvido" (ou quando a pessoa doa).
  const cadastros = visoes
    .filter((v) => v.situacao === 'sem_doacao' && (v.doador.aceita_whatsapp || v.doador.aceita_email))
    .filter((v) => !!v.doador.cadastrado_em && diasEntre(v.doador.cadastrado_em, hoje) <= DIAS_CADASTRO_RECENTE)
    .filter((v) => v.rel?.status_conversa !== 'resolvido')
    .sort((a, b) => (b.doador.cadastrado_em ?? '').localeCompare(a.doador.cadastrado_em ?? ''));

  return [
    { chave: 'atencao', titulo: 'Precisa de atenção hoje', itens: porData(atencao, (v) => v.rel?.proximo_contato ?? hoje) },
    { chave: 'aniversarios', titulo: 'Aniversariantes da semana', itens: aniversariantes },
    // Atrasos: quem está em aberto há mais tempo primeiro (mais perto de passar para o mês seguinte).
    // Voltaram a pagar depois de uma cobrança: confirmar a recuperação (conta no placar).
    { chave: 'voltaram', titulo: 'Voltaram a pagar depois da cobrança: confirmar recuperação', itens: porData(voltaram, (v) => v.ultimaCobranca, true) },
    { chave: 'atraso_1', titulo: 'Atraso de 1 mês', itens: porData(visoes.filter((v) => emAtraso(v, 'atraso_1')), (v) => v.atrasoDesde) },
    { chave: 'atraso_2', titulo: 'Atraso de 2 meses', itens: porData(visoes.filter((v) => emAtraso(v, 'atraso_2')), (v) => v.atrasoDesde) },
    { chave: 'atraso_3', titulo: 'Atraso de 3 meses ou mais', itens: porData(visoes.filter((v) => emAtraso(v, 'atraso_3')), (v) => v.atrasoDesde) },
    { chave: 'checkpoints', titulo: 'Checkpoints: atrasados, de hoje e dos próximos 7 dias', itens: porData(checkpoints, dataDoMarco) },
    {
      chave: 'pontuais',
      titulo: 'Pontuais para convidar',
      // Valor alto primeiro; depois a doação mais recente.
      itens: [...porData(pontuais, ultimaPontual, true)].sort((a, b) => Number(b.valorAlto) - Number(a.valorAlto)),
    },
    { chave: 'cadastros', titulo: 'Cadastros para converter (sem doação, últimos 6 meses)', itens: cadastros },
    { chave: 'em_dia', titulo: 'Mensais em dia', itens: porData(visoes.filter((v) => ativo(v) && v.situacao === 'em_dia'), (v) => v.plano?.dataProximo) },
    { chave: 'cancelado', titulo: 'Cancelados', itens: porData(visoes.filter((v) => v.situacao === 'cancelado'), (v) => v.principal?.finalizada_em, true) },
  ];
}
