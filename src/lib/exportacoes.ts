// O que vai na planilha de cada setor. Os títulos das colunas são os nomes do
// cabeçalho nos modelos do CASD (public/modelos/) e também os da planilha padrão.

import { numerosDoDoador } from './contato';
import type { VisaoDoador } from './carteira';
import {
  ABRANGENCIAS, ADERENCIAS, Edital, emAberto, ESFERAS, Inscricao, NIVEIS, ordemDaPlanilha, Projeto,
  rotuloDe, SITUACOES, STATUS_PROJETO,
} from './editais';
import { Evento, FREQUENCIAS, quando, rotuloSituacao, TIPOS } from './eventos';
import {
  DETALHES_VAZIOS, DetalhesEventos, Financeiro, financeiro, GastoEvento, MetaEvento, PatrocinioEvento, progressoDaMeta, SITUACOES_GASTO,
  SITUACOES_PATROCINIO, TarefaEvento,
} from './eventosDetalhe';
import { Parceria, etapaDoFunil, rotuloEtapa, rotuloInteresse, rotuloStatus } from './parceiros';
import type { Coluna, Exportacao } from './planilha';
import { NOME_SITUACAO } from './situacao';
import { diasEntre } from './texto';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const nomeDoMes = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1];
const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const dia = (ts: string | null | undefined) => (ts ? ts.slice(0, 10) : null);

// ---------------------------------------------------------------------------
// Editais — modelo "Monitoramento de Editais"
// ---------------------------------------------------------------------------

type EditalExportado = Edital & { projetos?: string };

export const COLUNAS_EDITAIS: Coluna<EditalExportado>[] = [
  { titulo: 'Nome do edital', outrosNomes: ['Edital', 'Nome'], largura: 38, valor: (e) => e.nome },
  { titulo: 'Organizador', outrosNomes: ['Financiador', 'Instituição', 'Órgão'], largura: 26, valor: (e) => e.organizador },
  { titulo: 'Situação', outrosNomes: ['Status'], largura: 18, valor: (e) => rotuloDe(SITUACOES, e.situacao) },
  { titulo: 'Aderência ao CASD', outrosNomes: ['Aderência'], valor: (e) => (e.aderencia ? rotuloDe(ADERENCIAS, e.aderencia) : null) },
  { titulo: 'Prioridade', valor: (e) => (e.prioridade ? rotuloDe(NIVEIS, e.prioridade) : null) },
  { titulo: 'Abertura', outrosNomes: ['Data de abertura', 'Início'], tipo: 'data', valor: (e) => e.abertura },
  { titulo: 'Prazo', outrosNomes: ['Data limite', 'Encerramento', 'Prazo final'], tipo: 'data', valor: (e) => e.prazo },
  {
    titulo: 'Dias restantes',
    tipo: 'numero',
    valor: () => null,
    // Igual à fórmula do modelo: inscritos, aprovados e fechados ficam em branco.
    formula: (ref) => {
      const p = ref('Prazo');
      const s = ref('Situação');
      if (!p) return null;
      const fechado = s ? `OR(${['Encerrado', 'Desclassificado', 'Concluído', 'Inscrito', 'Aprovado'].map((x) => `${s}="${x}"`).join(',')})` : 'FALSE';
      return `IF(ISNUMBER(${p}),IF(${fechado},"",${p}-TODAY()),"")`;
    },
  },
  { titulo: 'Valor / orçamento', outrosNomes: ['Valor', 'Orçamento', 'Valor máximo'], tipo: 'moeda', largura: 18, valor: (e) => e.valor },
  {
    titulo: 'Lei de incentivo / fonte do recurso',
    outrosNomes: ['Lei de incentivo', 'Fonte do recurso'],
    largura: 28,
    valor: (e) => e.fonte_recurso,
  },
  { titulo: 'Abrangência', valor: (e) => (e.abrangencia ? rotuloDe(ABRANGENCIAS, e.abrangencia) : null) },
  { titulo: 'Link', largura: 34, valor: (e) => e.link },
  { titulo: 'Observação', outrosNomes: ['Observações', 'Obs'], largura: 40, valor: (e) => e.observacao },
  { titulo: 'Responsável', valor: (e) => e.responsavel },
  { titulo: 'Fonte (Mais Impacto)', outrosNomes: ['Fonte', 'Onde encontrou'], largura: 22, valor: (e) => e.fonte_divulgacao },
  { titulo: 'Incluído em', tipo: 'data', valor: (e) => dia(e.criado_em) },
  { titulo: 'Projetos vinculados', outrosNomes: ['Projetos'], largura: 30, valor: (e) => e.projetos ?? null },
];

export const COLUNAS_DESCARTADOS: Coluna<Edital>[] = [
  { titulo: 'Edital', outrosNomes: ['Nome do edital'], largura: 38, valor: (e) => e.nome },
  { titulo: 'Organizador', largura: 26, valor: (e) => e.organizador },
  { titulo: 'Motivo da exclusão', outrosNomes: ['Motivo'], largura: 50, valor: (e) => e.motivo_descarte ?? e.observacao },
  { titulo: 'Prazo', tipo: 'data', valor: (e) => e.prazo },
  { titulo: 'Verificado em', tipo: 'data', valor: (e) => dia(e.atualizado_em) },
  { titulo: 'Fonte (Mais Impacto)', outrosNomes: ['Fonte'], largura: 22, valor: (e) => e.fonte_divulgacao },
];

interface LinhaLog { data: string; novos: number; atualizados: number; encerrados: number; revisar: number; proximo: string; obs: string }
const COLUNAS_LOG: Coluna<LinhaLog>[] = [
  { titulo: 'Data da execução', tipo: 'data', valor: (l) => l.data },
  { titulo: 'Editais novos', tipo: 'numero', valor: (l) => l.novos },
  { titulo: 'Editais atualizados', tipo: 'numero', valor: (l) => l.atualizados },
  { titulo: 'Marcados como encerrados', tipo: 'numero', valor: (l) => l.encerrados },
  { titulo: 'Itens "A revisar" (total)', outrosNomes: ['Itens A revisar'], tipo: 'numero', valor: (l) => l.revisar },
  { titulo: 'Próximo prazo (edital e data)', outrosNomes: ['Próximo prazo'], largura: 34, valor: (l) => l.proximo },
  { titulo: 'Observações', largura: 50, valor: (l) => l.obs },
];

export function exportarEditais(editais: Edital[], projetos: Projeto[], inscricoes: Inscricao[], hoje: string): Exportacao {
  const nomesProjetos = (id: string) =>
    inscricoes
      .filter((i) => i.edital_id === id)
      .map((i) => projetos.find((p) => p.id === i.projeto_id)?.titulo)
      .filter(Boolean)
      .join('; ');
  const monitorados = editais
    .filter((e) => e.situacao !== 'descartado')
    .sort((a, b) => ordemDaPlanilha(a) - ordemDaPlanilha(b) || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((e) => ({ ...e, projetos: nomesProjetos(e.id) }));
  const descartados = editais.filter((e) => e.situacao === 'descartado').sort((a, b) => (a.prazo ?? '').localeCompare(b.prazo ?? ''));

  const naSemana = (ts?: string) => !!ts && diasEntre(ts.slice(0, 10), hoje) <= 7;
  const proximo = monitorados
    .filter((e) => emAberto(e) && e.prazo && e.prazo >= hoje)
    .sort((a, b) => a.prazo!.localeCompare(b.prazo!))[0];
  const log: LinhaLog = {
    data: hoje,
    novos: editais.filter((e) => naSemana(e.criado_em)).length,
    atualizados: editais.filter((e) => !naSemana(e.criado_em) && naSemana(e.atualizado_em)).length,
    encerrados: editais.filter((e) => e.situacao === 'encerrado' && naSemana(e.atualizado_em)).length,
    revisar: monitorados.filter((e) => e.aderencia === 'a_revisar').length,
    proximo: proximo ? `${proximo.nome} – ${dataBr(proximo.prazo!)}` : '',
    obs: `Gerado pelo Portal do Captador (${monitorados.length} monitorados, ${descartados.length} descartados).`,
  };

  return {
    setor: 'editais',
    nome: 'Monitoramento de Editais',
    modelo: 'editais',
    abas: [
      {
        aba: 'Controle de Editais',
        colunas: COLUNAS_EDITAIS,
        itens: monitorados,
        ajustes: [{ celula: 'A1', texto: (t) => (/última atualização/i.test(t) ? `${t.replace(/(última atualização:).*$/i, '$1')} ${dataBr(hoje)}` : t) }],
        ajustesDrive: [{ celula: 'A1', depoisDe: 'última atualização:', texto: dataBr(hoje) }],
      },
      { aba: 'Descartados', colunas: COLUNAS_DESCARTADOS, itens: descartados },
      { aba: 'Log semanal', colunas: COLUNAS_LOG, itens: [log], modo: 'acrescentar' },
    ],
  };
}

// ---------------------------------------------------------------------------
// Projetos — sem modelo do CASD (planilha padrão)
// ---------------------------------------------------------------------------

export const COLUNAS_PROJETOS: Coluna<Projeto & { editais?: string }>[] = [
  { titulo: 'Título', outrosNomes: ['Projeto', 'Nome do projeto'], largura: 34, valor: (p) => p.titulo },
  { titulo: 'Esfera', valor: (p) => (p.esfera ? rotuloDe(ESFERAS, p.esfera) : null) },
  { titulo: 'Status', outrosNomes: ['Situação'], valor: (p) => rotuloDe(STATUS_PROJETO, p.status) },
  { titulo: 'Objetivo', depoisDe: 'Status', largura: 40, valor: (p) => p.objetivo ?? null },
  { titulo: 'Escopo', outrosNomes: ['Descrição', 'Resumo'], largura: 50, valor: (p) => p.escopo },
  { titulo: 'Quem pediu', outrosNomes: ['Solicitante'], largura: 22, valor: (p) => p.quem_pediu },
  { titulo: 'Responsável', depoisDe: 'Quem pediu', largura: 18, valor: (p) => p.responsavel ?? null },
  { titulo: 'Público atendido', outrosNomes: ['Beneficiários', 'Público'], tipo: 'numero', valor: (p) => p.publico_atendido },
  { titulo: 'Orçamento', outrosNomes: ['Valor'], tipo: 'moeda', valor: (p) => p.orcamento },
  { titulo: 'Link dos documentos', outrosNomes: ['Link', 'Documentos'], largura: 34, valor: (p) => p.link_documentos },
  { titulo: 'Editais vinculados', outrosNomes: ['Editais', 'Edital'], largura: 34, valor: (p) => p.editais ?? null },
  { titulo: 'Resumo para a assessoria', depoisDe: 'Link dos documentos', largura: 30, valor: (p) => p.link_resumo ?? null },
];

export function exportarProjetos(projetos: Projeto[], editais: Edital[], inscricoes: Inscricao[], hoje?: string): Exportacao {
  const nome = (a: Projeto, b: Projeto) => a.titulo.localeCompare(b.titulo, 'pt-BR');
  const ordem = STATUS_PROJETO.map((s) => s.valor);
  const itens = [...projetos]
    .sort((a, b) => ordem.indexOf(a.status) - ordem.indexOf(b.status) || nome(a, b))
    .map((p) => ({
      ...p,
      editais: inscricoes
        .filter((i) => i.projeto_id === p.id)
        .map((i) => editais.find((e) => e.id === i.edital_id)?.nome)
        .filter(Boolean)
        .join('; '),
    }));
  return {
    setor: 'projetos',
    nome: 'Banco de Projetos',
    modelo: 'projetos',
    abas: [
      {
        aba: 'Projetos',
        colunas: COLUNAS_PROJETOS,
        itens,
        ajustes: hoje ? [{ celula: 'D1', texto: (t) => (/última atualização/i.test(t) ? `${t.replace(/(última atualização:).*$/i, '$1')} ${dataBr(hoje)}` : t) }] : [],
        ajustesDrive: hoje ? [{ celula: 'D1', depoisDe: 'última atualização:', texto: dataBr(hoje) }] : [],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Doadores — modelo "Plano de abordagem", aba "Inadimplentes"
// ---------------------------------------------------------------------------

export interface ContatoDoador { doador_id: string; membro: string; canal: string; motivo: string; resultado: string | null; nota: string | null; criado_em: string }

interface LinhaInadimplente { v: VisaoDoador; contatos: ContatoDoador[]; responsavel: string | null; regularizado: boolean; dadosDe: string | null }

const STATUS_DA_CONVERSA: Record<string, string> = {
  lembrete_1: 'Contato iniciado',
  lembrete_2: 'Contato iniciado',
  aguardando_resposta: 'Aguardando retorno do primeiro contato',
  nova_mensagem: 'Contato iniciado',
  em_atendimento: 'Contato iniciado',
  contato_humano: 'Contato iniciado',
  resolvido: 'Apoio confirmado',
};

const CANAL_DO_DOADOR = (v: VisaoDoador) =>
  v.doador.aceita_whatsapp ? 'WhatsApp' : v.doador.aceita_ligacao ? 'Telefonema' : v.doador.aceita_email ? 'E-mail pessoal' : null;

const MENSAGEM_DA_FALHA: Record<string, string> = {
  atualizar_cartao: 'Atualizar o cartão da doação',
  lembrete: 'Lembrete de pagamento (saldo ou limite)',
  verificar: 'Verificar o pagamento da doação',
};

const mesesTexto = (n: number) => (n === 1 ? '1 mês' : `${n} meses`);

/**
 * Colunas da aba "Inadimplentes". A primeira (nome) identifica a pessoa: as
 * anotações que a equipe fizer em colunas extras da planilha acompanham o nome.
 * As três colunas de inadimplência são criadas na planilha se não existirem.
 */
export const COLUNAS_INADIMPLENTES: Coluna<LinhaInadimplente>[] = [
  { titulo: 'Nome da pessoa', outrosNomes: ['Nome', 'Doador'], largura: 28, valor: (l) => l.v.doador.nome },
  {
    titulo: 'Mês',
    outrosNomes: ['Mês de entrada'],
    // Mês em que a inadimplência começou.
    valor: (l) => (l.v.atrasoDesde ? `${nomeDoMes(l.v.atrasoDesde)}/${l.v.atrasoDesde.slice(0, 4)}` : null),
  },
  { titulo: 'Telefone / WhatsApp', outrosNomes: ['Telefone', 'Celular'], largura: 18, valor: (l) => numerosDoDoador(l.v.doador).map((x) => x.numero).join(' / ') || null },
  {
    titulo: 'Tempo de inadimplência',
    depoisDe: 'Telefone / WhatsApp',
    largura: 18,
    valor: (l) => (l.regularizado ? 'Regularizado' : l.v.mesesAtraso ? mesesTexto(l.v.mesesAtraso) : null),
  },
  { titulo: 'Inadimplente desde', depoisDe: 'Tempo de inadimplência', tipo: 'data', valor: (l) => (l.regularizado ? null : l.v.atrasoDesde) },
  {
    titulo: 'Valor em aberto',
    depoisDe: 'Inadimplente desde',
    tipo: 'moeda',
    valor: (l) => (!l.regularizado && l.v.mesesAtraso && l.v.principal?.valor ? l.v.mesesAtraso * l.v.principal.valor : null),
  },
  {
    titulo: 'Pagamentos conferidos em',
    depoisDe: 'Valor em aberto',
    tipo: 'data',
    // Data da importação da Trackmob: antes de cobrar, conferir se não pagou depois disso.
    valor: (l) => l.dadosDe,
  },
  {
    titulo: 'Contexto prévio relevante',
    outrosNomes: ['Contexto'],
    largura: 40,
    valor: (l) => {
      const p = l.v.principal;
      const partes = [
        p?.valor ? `R$ ${p.valor.toFixed(2).replace('.', ',')} ${(p.frequencia ?? '').toLowerCase()}`.trim() : null,
        p?.meio_pagamento ?? null,
        p?.criada_em ? `doador desde ${dataBr(p.criada_em)}` : null,
        l.v.falha?.mensagem ? `falha: ${l.v.falha.mensagem}` : null,
      ];
      return partes.filter(Boolean).join(' · ');
    },
  },
  { titulo: 'Canal preferencial de contato', outrosNomes: ['Canal'], valor: (l) => CANAL_DO_DOADOR(l.v) },
  {
    titulo: 'Mensagem-chave / proposta',
    outrosNomes: ['Mensagem-chave'],
    largura: 30,
    valor: (l) => (l.regularizado ? null : l.v.falha ? MENSAGEM_DA_FALHA[l.v.falha.motivo] : 'Verificar o pagamento da doação'),
  },
  { titulo: 'Responsável pela abordagem', outrosNomes: ['Responsável'], valor: (l) => l.responsavel },
  ...[0, 1, 2, 3].map((i): Coluna<LinhaInadimplente> => ({
    titulo: `Data do ${i + 1}º contato`,
    tipo: 'data',
    valor: (l) => dia(l.contatos[i]?.criado_em),
  })),
  {
    titulo: 'Resumo do último retorno',
    outrosNomes: ['Último retorno'],
    largura: 34,
    valor: (l) => {
      const u = l.contatos[l.contatos.length - 1];
      return u ? [u.resultado, u.nota].filter(Boolean).join(' — ') || null : null;
    },
  },
  {
    titulo: 'Resumo da próxima ação prevista',
    outrosNomes: ['Próxima ação'],
    largura: 30,
    valor: (l) => (!l.regularizado && l.v.rel?.proximo_contato ? `Novo contato em ${dataBr(l.v.rel.proximo_contato)}` : null),
  },
  {
    titulo: 'Status da abordagem',
    outrosNomes: ['Status'],
    largura: 24,
    valor: (l) =>
      l.regularizado
        ? 'Apoio confirmado'
        : l.v.rel?.status_conversa
          ? STATUS_DA_CONVERSA[l.v.rel.status_conversa]
          : l.contatos.length
            ? 'Contato iniciado'
            : null,
  },
  { titulo: 'Observações', largura: 40, valor: (l) => (l.regularizado ? 'Regularizou o pagamento' : l.v.rel?.anotacoes ?? null) },
];

/**
 * A aba "Inadimplentes" como retrato de agora: quem está em atraso (mais
 * antigo primeiro) e, no fim, quem regularizou depois de uma cobrança nos
 * últimos 60 dias.
 */
export function exportarInadimplentes(
  visoes: VisaoDoador[],
  contatos: ContatoDoador[],
  nomeDoMembro: (email: string) => string,
  hoje: string,
  dadosDe: string | null = null,
): Exportacao {
  const cobrancasDe = (id: string, dias: number) =>
    contatos
      .filter((c) => c.doador_id === id && c.motivo === 'cobranca' && diasEntre(c.criado_em.slice(0, 10), hoje) <= dias)
      .sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const linha = (v: VisaoDoador, regularizado: boolean): LinhaInadimplente => {
    const meus = cobrancasDe(v.doador.id, regularizado ? 60 : 180).slice(-4);
    const resp = v.rel?.responsavel ?? meus[0]?.membro ?? null;
    return { v, contatos: meus, responsavel: resp ? nomeDoMembro(resp) : null, regularizado, dadosDe };
  };
  const nome = (v: VisaoDoador) => v.doador.nome ?? '';
  const atrasados = visoes
    .filter((v) => v.situacao === 'atraso_1' || v.situacao === 'atraso_2' || v.situacao === 'atraso_3')
    .sort((a, b) => (b.mesesAtraso ?? 0) - (a.mesesAtraso ?? 0) || nome(a).localeCompare(nome(b), 'pt-BR'))
    .map((v) => linha(v, false));
  const regularizados = visoes
    .filter((v) => v.situacao === 'em_dia' && cobrancasDe(v.doador.id, 60).length > 0)
    .sort((a, b) => nome(a).localeCompare(nome(b), 'pt-BR'))
    .map((v) => linha(v, true));
  return {
    setor: 'doadores',
    nome: 'Plano de abordagem',
    modelo: 'abordagem',
    abas: [{ aba: 'Inadimplentes', colunas: COLUNAS_INADIMPLENTES, itens: [...atrasados, ...regularizados] }],
  };
}

/**
 * Carteira completa (plano de doadores). Sem celular, e-mail ou dado de
 * pagamento: serve para acompanhar o plano, não para contato.
 */
export const COLUNAS_DOADORES: Coluna<VisaoDoador>[] = [
  { titulo: 'ID do doador', outrosNomes: ['ID'], valor: (v) => v.doador.id },
  { titulo: 'Nome', outrosNomes: ['Doador', 'Nome do doador'], largura: 30, valor: (v) => v.doador.nome },
  { titulo: 'Situação', outrosNomes: ['Status'], largura: 22, valor: (v) => NOME_SITUACAO[v.situacao] },
  { titulo: 'Meses em atraso', tipo: 'numero', valor: (v) => v.mesesAtraso },
  { titulo: 'Valor da doação', outrosNomes: ['Valor'], tipo: 'moeda', valor: (v) => v.principal?.valor ?? null },
  { titulo: 'Frequência', valor: (v) => v.principal?.frequencia ?? null },
  { titulo: 'Doador desde', outrosNomes: ['Data de início', 'Início'], tipo: 'data', valor: (v) => v.principal?.criada_em ?? null },
  { titulo: 'Momento no plano', outrosNomes: ['Checkpoint atual', 'Etapa do plano'], largura: 22, valor: (v) => v.plano?.atual?.nome ?? null },
  { titulo: 'Próximo checkpoint', largura: 22, valor: (v) => v.plano?.proximo.nome ?? null },
  { titulo: 'Data do próximo checkpoint', tipo: 'data', valor: (v) => v.plano?.dataProximo ?? null },
  { titulo: 'Brinde pendente', largura: 22, valor: (v) => (v.brindeDevido && v.brinde?.status !== 'entregue' ? v.brindeDevido.nome : null) },
  { titulo: 'Próximo contato', tipo: 'data', valor: (v) => v.rel?.proximo_contato ?? null },
  { titulo: 'Aceita WhatsApp', valor: (v) => (v.doador.aceita_whatsapp ? 'Sim' : 'Não') },
];

export function exportarCarteira(visoes: VisaoDoador[]): Exportacao {
  return { setor: 'doadores', nome: 'Carteira de doadores', abas: [{ aba: 'Carteira', colunas: COLUNAS_DOADORES, itens: visoes }] };
}

// ---------------------------------------------------------------------------
// Parceiros — modelo "Plano de abordagem", aba "Parcerias e Doações PJ"
// ---------------------------------------------------------------------------

export const COLUNAS_PARCERIAS: Coluna<Parceria>[] = [
  { titulo: 'Organização', outrosNomes: ['Empresa', 'Organização parceira'], largura: 28, valor: (p) => p.organizacao },
  { titulo: 'Nome da pessoa', outrosNomes: ['Contato'], largura: 24, valor: (p) => p.pessoa },
  { titulo: 'Cargo', valor: (p) => p.cargo },
  { titulo: 'E-mail', largura: 26, valor: (p) => p.email },
  { titulo: 'Telefone / WhatsApp', outrosNomes: ['Telefone'], largura: 18, valor: (p) => p.telefone },
  { titulo: 'Perfil em rede social (LinkedIn)', outrosNomes: ['Perfil em rede social', 'LinkedIn'], largura: 26, valor: (p) => p.rede_social },
  { titulo: 'Contexto prévio relevante', outrosNomes: ['Contexto'], largura: 36, valor: (p) => p.contexto },
  { titulo: 'Canal preferencial de contato', outrosNomes: ['Canal'], valor: (p) => p.canal },
  { titulo: 'Mensagem-chave / proposta', outrosNomes: ['Mensagem-chave'], largura: 32, valor: (p) => p.mensagem },
  { titulo: 'Tipo de parceria pretendida', outrosNomes: ['Tipo de parceria'], largura: 24, valor: (p) => p.tipo },
  { titulo: 'Responsável pela abordagem', outrosNomes: ['Responsável'], valor: (p) => p.responsavel },
  { titulo: 'Data do 1º contato', tipo: 'data', valor: (p) => p.contato_1 },
  { titulo: 'Data do 2º contato', tipo: 'data', valor: (p) => p.contato_2 },
  { titulo: 'Data do 3º contato', tipo: 'data', valor: (p) => p.contato_3 },
  { titulo: 'Data do 4º contato', tipo: 'data', valor: (p) => p.contato_4 },
  { titulo: 'Resumo do último retorno', outrosNomes: ['Último retorno'], largura: 34, valor: (p) => p.ultimo_retorno },
  { titulo: 'Resumo da próxima ação prevista', outrosNomes: ['Próxima ação'], largura: 30, valor: (p) => p.proxima_acao },
  { titulo: 'Status da abordagem', outrosNomes: ['Status'], largura: 26, valor: (p) => rotuloStatus(p.status) },
  { titulo: 'Interesse', depoisDe: 'Status da abordagem', largura: 22, valor: (p) => rotuloInteresse(p.interesse) },
  { titulo: 'Etapa do funil', depoisDe: 'Interesse', largura: 16, valor: (p) => rotuloEtapa(etapaDoFunil(p)) },
  { titulo: 'Observações', largura: 36, valor: (p) => p.observacoes },
];

export function exportarParcerias(lista: Parceria[]): Exportacao {
  const itens = [...lista].sort((a, b) => (a.contato_1 ?? '9999').localeCompare(b.contato_1 ?? '9999') || a.organizacao.localeCompare(b.organizacao, 'pt-BR'));
  return {
    setor: 'parceiros',
    nome: 'Plano de abordagem',
    modelo: 'abordagem',
    abas: [{ aba: 'Parcerias e Doações PJ', colunas: COLUNAS_PARCERIAS, itens }],
  };
}

// ---------------------------------------------------------------------------
// Eventos — modelo "Calendário de Eventos" (criado pelo portal)
// ---------------------------------------------------------------------------

type EventoComContas = Evento & { contas?: Financeiro };

export const COLUNAS_EVENTOS: Coluna<EventoComContas>[] = [
  { titulo: 'Evento', outrosNomes: ['Nome', 'Nome do evento'], largura: 32, valor: (e) => e.nome },
  { titulo: 'Tipo', valor: (e) => e.tipos.map((t) => TIPOS.find((x) => x.valor === t)!.sigla).join('/') || null },
  { titulo: 'Situação', outrosNomes: ['Status'], largura: 20, valor: (e) => rotuloSituacao(e.situacao) },
  { titulo: 'Quando (previsão)', outrosNomes: ['Quando', 'Previsão'], largura: 30, valor: (e) => quando(e) },
  { titulo: 'Início', outrosNomes: ['De'], tipo: 'data', valor: (e) => e.inicio },
  { titulo: 'Fim', outrosNomes: ['Até'], tipo: 'data', valor: (e) => e.fim },
  { titulo: 'Data confirmada', valor: (e) => (e.frequencia === 'unico' && e.inicio ? (e.data_confirmada ? 'Sim' : 'Não (especulada)') : null) },
  { titulo: 'Frequência', valor: (e) => FREQUENCIAS.find((f) => f.valor === e.frequencia)?.rotulo ?? null },
  { titulo: 'Local', largura: 22, valor: (e) => e.local },
  { titulo: 'Responsável', valor: (e) => e.responsavel },
  { titulo: 'Meta de arrecadação', outrosNomes: ['Meta'], tipo: 'moeda', valor: (e) => e.meta },
  { titulo: 'Arrecadado', tipo: 'moeda', valor: (e) => e.arrecadado },
  { titulo: 'Patrocínio recebido', depoisDe: 'Arrecadado', tipo: 'moeda', valor: (e) => e.contas?.patrocinioRecebido ?? null },
  { titulo: 'Gastos realizados', depoisDe: 'Patrocínio recebido', tipo: 'moeda', valor: (e) => e.contas?.gastosRealizados ?? null },
  { titulo: 'Saldo', depoisDe: 'Gastos realizados', tipo: 'moeda', valor: (e) => e.contas?.saldo ?? null },
  { titulo: 'Cotas de patrocínio', outrosNomes: ['Cotas'], largura: 30, valor: (e) => e.cotas },
  { titulo: 'Descrição', outrosNomes: ['Observações'], largura: 40, valor: (e) => e.descricao },
  { titulo: 'Link', largura: 28, valor: (e) => e.link },
];

type ComEvento<T> = T & { evento: string };
const rotulo = <V extends string>(lista: { valor: V; rotulo: string }[], v: V) => lista.find((x) => x.valor === v)?.rotulo ?? v;

export const COLUNAS_METAS: Coluna<ComEvento<MetaEvento>>[] = [
  { titulo: 'Evento', largura: 32, valor: (m) => m.evento },
  { titulo: 'Meta', largura: 34, valor: (m) => m.descricao },
  { titulo: 'Unidade', valor: (m) => m.unidade },
  { titulo: 'Alvo', tipo: 'numero', valor: (m) => m.alvo },
  { titulo: 'Atual', tipo: 'numero', valor: (m) => m.atual },
  { titulo: '% atingido', tipo: 'numero', valor: (m) => progressoDaMeta(m) },
  { titulo: 'Observação', largura: 36, valor: (m) => m.observacao },
];

export const COLUNAS_GASTOS: Coluna<ComEvento<GastoEvento>>[] = [
  { titulo: 'Evento', largura: 32, valor: (g) => g.evento },
  { titulo: 'Descrição', largura: 34, valor: (g) => g.descricao },
  { titulo: 'Categoria', valor: (g) => g.categoria },
  { titulo: 'Fornecedor', largura: 22, valor: (g) => g.fornecedor },
  { titulo: 'Previsto', tipo: 'moeda', valor: (g) => g.previsto },
  { titulo: 'Realizado', tipo: 'moeda', valor: (g) => g.realizado },
  { titulo: 'Situação', valor: (g) => rotulo(SITUACOES_GASTO, g.situacao) },
  { titulo: 'Data', tipo: 'data', valor: (g) => g.data },
  { titulo: 'Comprovante', largura: 30, valor: (g) => g.comprovante },
];

export const COLUNAS_PATROCINADORES: Coluna<ComEvento<PatrocinioEvento>>[] = [
  { titulo: 'Evento', largura: 32, valor: (p) => p.evento },
  { titulo: 'Empresa', largura: 30, valor: (p) => p.empresa },
  { titulo: 'Cota', valor: (p) => p.cota },
  { titulo: 'Valor', tipo: 'moeda', valor: (p) => p.valor },
  { titulo: 'Situação', valor: (p) => rotulo(SITUACOES_PATROCINIO, p.situacao) },
  { titulo: 'Contrapartidas', largura: 36, valor: (p) => p.contrapartidas },
  { titulo: 'Contato', largura: 26, valor: (p) => p.contato },
  { titulo: 'Observação', largura: 32, valor: (p) => p.observacao },
];

export const COLUNAS_TAREFAS: Coluna<ComEvento<TarefaEvento>>[] = [
  { titulo: 'Evento', largura: 32, valor: (t) => t.evento },
  { titulo: 'Tarefa', largura: 44, valor: (t) => t.descricao },
  { titulo: 'Responsável', valor: (t) => t.responsavel },
  { titulo: 'Prazo', tipo: 'data', valor: (t) => t.prazo },
  { titulo: 'Feita', valor: (t) => (t.feita ? 'Sim' : 'Não') },
];

export function exportarEventos(eventos: Evento[], hoje?: string, detalhes: DetalhesEventos = DETALHES_VAZIOS): Exportacao {
  const ordem = (e: Evento) => (e.frequencia === 'unico' ? (e.inicio ? `1${e.inicio}` : '2') : '3');
  const ordenados = [...eventos].sort((a, b) => ordem(a).localeCompare(ordem(b)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const itens = ordenados.map((e) => ({ ...e, contas: financeiro(e, detalhes.gastos, detalhes.patrocinadores) }));
  const posicao = new Map(ordenados.map((e, i) => [e.id, i]));
  const nome = new Map(eventos.map((e) => [e.id, e.nome]));
  // Linhas das subabas na ordem do calendário; itens de eventos apagados ficam de fora.
  const doEvento = <T extends { evento_id: string }>(xs: T[], desempate: (a: T, b: T) => number) =>
    xs
      .filter((x) => nome.has(x.evento_id))
      .sort((a, b) => posicao.get(a.evento_id)! - posicao.get(b.evento_id)! || desempate(a, b))
      .map((x) => ({ ...x, evento: nome.get(x.evento_id)! }));
  const pt = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
  const titulo = (t: string) => ({
    ajustes: hoje ? [{ celula: 'D1', texto: (x: string) => (/última atualização/i.test(x) ? `${x.replace(/(última atualização:).*$/i, '$1')} ${dataBr(hoje)}` : x) }] : [],
    ajustesDrive: hoje ? [{ celula: 'D1', depoisDe: 'última atualização:', texto: dataBr(hoje) }] : [],
    aba: t,
  });
  return {
    setor: 'eventos',
    nome: 'Calendário de Eventos',
    modelo: 'eventos',
    abas: [
      { ...titulo('Eventos'), colunas: COLUNAS_EVENTOS, itens },
      { ...titulo('Metas'), colunas: COLUNAS_METAS, itens: doEvento(detalhes.metas, (a, b) => pt(a.descricao, b.descricao)), chave: ['Evento', 'Meta'] },
      {
        ...titulo('Gastos'), colunas: COLUNAS_GASTOS, chave: ['Evento', 'Descrição'],
        itens: doEvento(detalhes.gastos, (a, b) => (a.data ?? '9999').localeCompare(b.data ?? '9999') || pt(a.descricao, b.descricao)),
      },
      { ...titulo('Patrocinadores'), colunas: COLUNAS_PATROCINADORES, itens: doEvento(detalhes.patrocinadores, (a, b) => pt(a.empresa, b.empresa)), chave: ['Evento', 'Empresa'] },
      {
        ...titulo('Tarefas'), colunas: COLUNAS_TAREFAS, chave: ['Evento', 'Tarefa'],
        itens: doEvento(detalhes.tarefas, (a, b) => Number(a.feita) - Number(b.feita) || (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999')),
      },
    ],
  };
}
