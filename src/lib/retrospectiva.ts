// Retrospectiva do ano para cada doador recorrente: os dados que o vídeo personalizado usa.
// Sem valores em reais, e-mail, telefone ou documento: só o que aparece no vídeo.
import type { Coluna, Exportacao } from './planilha';
import type { VisaoDoador } from './carteira';
import { desistiu } from './recuperacao';

export interface LinhaRetrospectiva {
  codigo: string;
  primeiroNome: string;
  tratamento: 'm' | 'f' | '';
  mensalDesde: string;
  tempo: string;
  mesesNoAno: number;
  selo1: string;
  selo2: string;
  campanhaDeOrigem: string;
  arquivo: string;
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

/** Posição de antiguidade entre os recorrentes (0 = mais antigo, 1 = mais novo). */
function posicoes(datas: { id: string; inicio: string }[]): Map<string, number> {
  const ordem = [...datas].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const n = Math.max(1, ordem.length - 1);
  return new Map(ordem.map((d, i) => [d.id, i / n]));
}

/**
 * Selos em ordem de prioridade; cada doador fica com os dois primeiros que valem para ele.
 * O último ("N meses com o CASD") vale para todos, então ninguém fica sem selo.
 */
export function linhasRetrospectiva(visoes: VisaoDoador[], ano: number): LinhaRetrospectiva[] {
  const fimDoAno = `${ano}-12-31`;
  const alvo = visoes.filter((v) => v.inicio && v.plano && v.inicio <= fimDoAno && !desistiu(v.recuperado));
  const antiguidade = posicoes(alvo.map((v) => ({ id: v.doador.id, inicio: v.inicio! })));
  const valores = alvo.map((v) => v.valorMensal ?? 0).sort((a, b) => b - a);
  // Só quem está acima do primeiro valor fora dos 10% do topo: empates não inflam o grupo.
  const corteValor = valores[Math.ceil(valores.length * 0.1)] ?? Infinity;

  return alvo
    .map((v) => {
      const inicio = v.inicio!;
      const pos = antiguidade.get(v.doador.id) ?? 1;
      const pagos = new Set(
        v.cobrancas
          .filter((c) => c.pago_em && (c.vencimento ?? '').startsWith(String(ano)))
          .map((c) => c.competencia ?? (c.vencimento ?? '').slice(0, 7)),
      ).size;
      const origem = [...v.doacoes].sort((a, b) => (a.criada_em ?? '').localeCompare(b.criada_em ?? ''))[0];
      const campanha = origem?.campanha?.trim() ?? '';
      const jogo = /jogo dos amigos/i.test(campanha) ? (campanha.match(/20\d\d/)?.[0] ?? (origem?.criada_em ?? '').slice(0, 4)) : null;
      const recuperadoNoAno = !!v.recuperado && !desistiu(v.recuperado) && v.recuperado.recuperado_em.startsWith(String(ano));
      const rel = v.rel;

      const selos = [
        pos <= 0.1 && 'Entre os 10% doadores mais antigos do CASD',
        (v.valorMensal ?? 0) > corteValor && 'Entre os 10% que mais contribuem com o CASD',
        pos > 0.1 && pos <= 0.25 && 'Entre os 25% doadores mais antigos do CASD',
        pagos >= 12 && `Presente em todos os 12 meses de ${ano}`,
        recuperadoNoAno && `Voltou para o CASD em ${ano}`,
        jogo && `Chegou pelo Jogo dos Amigos ${jogo}`,
        rel?.iteano && (rel.turma_ita ? `Do ITA para o CASD · ${rel.turma_ita}` : 'Do ITA para o CASD'),
        inicio >= `${ano}-10-01` && `Chegou na reta final de ${ano}`,
        inicio >= `${ano}-01-01` && inicio < `${ano}-10-01` && `Primeiro ano com o CASD`,
        pagos > 0 && `${pagos} ${pagos === 1 ? 'mês' : 'meses'} com o CASD em ${ano}`,
      ].filter((s): s is string => !!s);

      const d = new Date(`${inicio}T12:00:00Z`);
      const nome = primeiroNome(v.doador.nome);
      const codigo = v.doador.id.slice(0, 8);
      return {
        codigo,
        primeiroNome: nome,
        tratamento: (rel?.tratamento === 'm' || rel?.tratamento === 'f' ? rel.tratamento : '') as 'm' | 'f' | '',
        mensalDesde: `${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`,
        tempo: textoDoTempo(v.plano!.mesesDeDoacao),
        mesesNoAno: pagos,
        selo1: selos[0] ?? '',
        selo2: selos[1] ?? '',
        campanhaDeOrigem: campanha,
        arquivo: `${semAcento(nome).replace(/[^A-Za-z]/g, '') || 'Doador'}_${codigo}.mp4`,
      };
    })
    .sort((a, b) => a.primeiroNome.localeCompare(b.primeiroNome, 'pt-BR'));
}

const COLUNAS: Coluna<LinhaRetrospectiva>[] = [
  { titulo: 'Código', valor: (l) => l.codigo },
  { titulo: 'Primeiro nome', largura: 16, valor: (l) => l.primeiroNome },
  { titulo: 'Tratamento (m/f)', valor: (l) => l.tratamento },
  { titulo: 'Mensal desde', largura: 20, valor: (l) => l.mensalDesde },
  { titulo: 'Tempo com o CASD', largura: 20, valor: (l) => l.tempo },
  { titulo: 'Meses doando no ano', tipo: 'numero', valor: (l) => l.mesesNoAno },
  { titulo: 'Selo 1', largura: 44, valor: (l) => l.selo1 },
  { titulo: 'Selo 2', largura: 44, valor: (l) => l.selo2 },
  { titulo: 'Campanha de origem', largura: 30, valor: (l) => l.campanhaDeOrigem },
  { titulo: 'Arquivo do vídeo', largura: 24, valor: (l) => l.arquivo },
];

export function exportarRetrospectiva(visoes: VisaoDoador[], ano: number): Exportacao {
  return { setor: 'doadores', nome: `Retrospectiva ${ano}`, abas: [{ aba: `Retrospectiva ${ano}`, colunas: COLUNAS, itens: linhasRetrospectiva(visoes, ano) }] };
}
