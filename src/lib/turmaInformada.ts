import Papa from 'papaparse';

// Turma do ITA informada pelo próprio doador no formulário de doação (relatório de fichas da Trackmob).
// O campo é livre: muitos pais e parentes escrevem a turma do aluno ("filho da T27"), e alguns pais
// escrevem só a turma, sem dizer que são pais. Por isso nada é marcado sozinho: o portal sugere
// e o diretor confirma um a um.

export type SituacaoTurma = 'formado' | 'estudando' | 'sem-numero';

export interface TurmaLida {
  ano: number | null;
  situacao: SituacaoTurma;
  /** A resposta fala em filho, pai, mãe, membro… (é de um parente ou de quem trouxe). */
  parente: boolean;
}

const PARENTE = /\b(filh\w*|pai|mae|net[oa]s?|sobrinh\w*|irma[os]?|ti[oa]s?|avo|avos|esposa|marido|namorad\w*|amig\w*|meu|minha|membro\w*|genro|nora|cunhad\w*|prim[oa]s?|enteado\w*)\b/;

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Lê uma resposta como "T22", "22", "turma 1998", "Mec-24" ou "Filho da T27". Turma = ano de formatura. */
export function interpretarTurma(resposta: string, anoAtual: number): TurmaLida {
  const texto = semAcento(resposta);
  const parente = PARENTE.test(texto);
  const numero = texto.match(/\d+/)?.[0];
  if (!numero || numero.length === 3 || numero.length > 4) return { ano: null, situacao: 'sem-numero', parente };
  let ano = Number(numero);
  if (numero.length <= 2) ano = ano >= 50 ? 1900 + ano : 2000 + ano;
  if (ano < 1950 || ano > anoAtual + 6) return { ano: null, situacao: 'sem-numero', parente };
  return { ano, situacao: ano <= anoAtual ? 'formado' : 'estudando', parente };
}

const ehCampoTurma = (chave: string) => semAcento(chave).replace(/[^a-z]/g, '') === 'turmaita';

/**
 * Do CSV do relatório de fichas, tira só o e-mail e a resposta do campo Turma ITA.
 * O resto do arquivo (cartão, CPF, endereço…) não é guardado nem devolvido.
 */
export function turmasDasFichas(csv: string): { respostas: Map<string, string[]>; linhasLidas: number; semEmail: boolean } {
  const { data } = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
  const [cabecalho = [], ...linhas] = data;
  const iEmail = cabecalho.findIndex((t) => semAcento(t).replace(/[^a-z]/g, '') === 'email');
  const respostas = new Map<string, string[]>();
  if (iEmail < 0) return { respostas, linhasLidas: linhas.length, semEmail: true };
  for (const linha of linhas) {
    const email = (linha[iEmail] ?? '').trim().toLowerCase();
    if (!email) continue;
    for (const celula of linha) {
      if (!/turma.?ita/i.test(celula)) continue;
      for (const parte of celula.split(';')) {
        const i = parte.indexOf(':');
        if (i < 0 || !ehCampoTurma(parte.slice(0, i))) continue;
        const valor = parte.slice(i + 1).trim();
        if (!valor) continue;
        const lista = respostas.get(email) ?? [];
        if (!lista.includes(valor)) lista.push(valor);
        respostas.set(email, lista);
      }
    }
  }
  return { respostas, linhasLidas: linhas.length, semEmail: false };
}

/** Junta as respostas de um mesmo e-mail: vale a primeira com número; é parente se alguma falar em parente. */
export function resumirRespostas(respostas: string[], anoAtual: number): TurmaLida & { sugerir: boolean } {
  const lidas = respostas.map((r) => interpretarTurma(r, anoAtual));
  const comNumero = lidas.find((l) => l.ano !== null) ?? lidas[0] ?? { ano: null, situacao: 'sem-numero' as const, parente: false };
  const parente = lidas.some((l) => l.parente);
  return { ...comNumero, parente, sugerir: comNumero.situacao === 'formado' && !parente };
}
