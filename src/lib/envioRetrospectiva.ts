// Lista de envio da retrospectiva: quem recebe em cada dia, na mesma ordem e divisão do script dos vídeos
// (todos os mensais e depois a doação única, em ordem alfabética; --dia 1 e 2 = cada metade).
// Traz o nome completo, o número, um link que abre a conversa no WhatsApp e a mensagem de cada um. Só para a Captação:
// esta planilha NÃO vai para o Claude que gera os vídeos.
import type { VisaoDoador } from './carteira';
import type { Coluna, Exportacao } from './planilha';
import type { Ficha } from './fichas';
import { formatarCelular, numeroParaWhatsApp, telefoneInternacional } from './contato';
import { retrospectivaCompleta } from './retrospectiva';

/** Saudação + apresentação (a saudação vem da fórmula da planilha, pela hora em que ela é aberta). */
export function apresentacao(nome: string, saudacao = 'Boa tarde'): string {
  return `${saudacao}, ${nome ? `${nome}, ` : ''}tudo bem? Aqui quem fala é o Rafael, diretor de captação do CASD, esse é o nosso novo número de contato.`;
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const FEMININOS = new Set(['beatriz', 'raquel', 'rachel', 'isabel', 'mabel', 'ester', 'esther', 'miriam', 'mirian', 'ingrid', 'lilian', 'vivian',
  'karen', 'ellen', 'helen', 'carmen', 'ruth', 'rute', 'agnes', 'ines', 'lourdes', 'mercedes', 'thais', 'tais', 'isis', 'iris', 'yasmin', 'jasmin',
  'kelly', 'sueli', 'marli', 'shirley', 'evelyn', 'nicole', 'monique', 'ivone', 'cleide', 'neide', 'noemi', 'lais', 'cristal', 'raissa', 'abigail', 'judite', 'edite']);
const MASCULINOS = new Set(['luca', 'joshua', 'nikita', 'jose', 'andre', 'davi', 'luiz', 'luis', 'caique', 'kaique', 'jorge', 'igor', 'ivan', 'allan', 'alan',
  'ryan', 'kaua', 'juan', 'noah', 'ali', 'yuri', 'rene', 'jair', 'ademir', 'valdir', 'edir', 'eli', 'levi', 'ravi', 'rui', 'ary', 'thierry', 'henry', 'harry']);
/** Gênero pelo primeiro nome, quando o cadastro não diz ('' = não dá para saber). */
export function generoPeloNome(nome: string): 'm' | 'f' | '' {
  const n = semAcento(nome.trim().split(/\s+/)[0] ?? '');
  if (!n) return '';
  if (FEMININOS.has(n)) return 'f';
  if (MASCULINOS.has(n)) return 'm';
  if (/(a|ane|ine|ele|elle|ise|ice|ete|ette|iz|lyn|ah|ly)$/.test(n)) return 'f';
  if (/(o|son|el|us|os|as|or|ur|er|ique|ipe|e[iu]|ton|im|am|an|on|ir|ar|ael|iel|il|i)$/.test(n)) return 'm';
  return '';
}

// Duas mensagens de uma linha cada: célula com quebra de linha vai entre aspas quando copiada do Excel.
export function textoDoVideo(tratamento: string, ano = 2026): [string, string] {
  const doador = tratamento === 'f' ? 'doadora' : tratamento === 'm' ? 'doador' : 'doador(a)';
  return [
    `Para finalizar o ano com chave de ouro e como forma de agradecimento pelo seu apoio ao longo de ${ano}, queremos recordar com você tudo o que foi feito no CASD ao longo desses 12 meses e como você foi parte essencial disso.`,
    `Por isso, fizemos um vídeo de retrospectiva do seu ano como ${doador} e produzimos a nossa revista anual, para mostrar para onde seu apoio foi.`,
  ];
}

/** Depois do vídeo e da revista: a mesma frase final do vídeo. */
export function mensagemFinal(situacao: string, ano = 2026): string {
  const fim = situacao === 'em dia' ? 'continuar contando com você' : situacao === 'inadimplente' || situacao === 'parou' ? 'poder voltar a contar com você' : 'poder contar com você';
  return `Em nome de todo o CASD, agradecemos seu apoio e esperamos ${fim} em ${ano + 1}.`;
}

export interface LinhaEnvio {
  dia: number;
  ordem: number;
  nome: string;
  tipo: string;
  situacao: string;
  whatsapp: string;
  aceitaWhatsapp: string;
  link: string;
  primeiroNome: string;
  mensagem1: string;
  mensagem2: string;
  mensagem3: string;
  mensagem4: string;
  arquivo: string;
}

export function listaDeEnvio(visoes: VisaoDoador[], ano: number, fichas: Ficha[]): LinhaEnvio[] {
  const { mensais, pontuais } = retrospectivaCompleta(visoes, ano, fichas);
  const porCodigo = new Map(visoes.map((v) => [v.doador.id.slice(0, 8), v]));
  const fichasDe = new Map<string, Ficha[]>();
  for (const f of fichas) fichasDe.set(f.email, [...(fichasDe.get(f.email) ?? []), f]);
  const todos = [
    ...mensais.map((l) => ({ l, tipo: 'mensal' as const, email: '' })),
    ...pontuais.map((l) => ({ l, tipo: 'pontual' as const, email: (l as { email?: string }).email ?? '' })),
  ];
  const tam = Math.max(1, Math.ceil(todos.length / 2));
  return todos.map(({ l, tipo, email }, i) => {
    const v = porCodigo.get(l.codigo);
    const minhas = fichasDe.get(email) ?? [];
    const cadastros = v ? [v.doador, ...(v.vinculados ?? [])] : [];
    const numero = cadastros.map((d) => numeroParaWhatsApp(d)).find(Boolean) ?? minhas.map((f) => f.telefone).find(Boolean) ?? null;
    const aceita = v?.doador.aceita_whatsapp;
    return {
      dia: Math.floor(i / tam) + 1,
      ordem: i + 1,
      nome: v?.doador.nome ?? minhas.find((f) => f.nome)?.nome ?? l.primeiroNome,
      tipo: tipo === 'mensal' ? 'Mensal' : 'Doação única',
      situacao: l.situacao || '—',
      whatsapp: formatarCelular(numero) ?? '',
      aceitaWhatsapp: aceita === false ? 'não' : aceita ? 'sim' : '?',
      link: telefoneInternacional(numero) ? `https://wa.me/${telefoneInternacional(numero)}` : '',
      primeiroNome: l.primeiroNome,
      mensagem1: apresentacao(l.primeiroNome),
      mensagem2: textoDoVideo(l.tratamento || generoPeloNome(l.primeiroNome), ano)[0],
      mensagem3: textoDoVideo(l.tratamento || generoPeloNome(l.primeiroNome), ano)[1],
      mensagem4: mensagemFinal(l.situacao, ano),
      arquivo: l.arquivo,
    };
  });
}

const COLUNAS: Coluna<LinhaEnvio>[] = [
  { titulo: 'Dia', tipo: 'numero', valor: (l) => l.dia },
  { titulo: 'Ordem', tipo: 'numero', valor: (l) => l.ordem },
  { titulo: 'Nome', largura: 30, valor: (l) => l.nome },
  { titulo: 'Tipo', valor: (l) => l.tipo },
  { titulo: 'Situação', valor: (l) => l.situacao },
  { titulo: 'WhatsApp', largura: 18, valor: (l) => l.whatsapp },
  { titulo: 'Aceita WhatsApp', valor: (l) => l.aceitaWhatsapp },
  { titulo: 'Link', largura: 28, valor: (l) => l.link },
  // O link com a mensagem dentro passaria do limite de 255 caracteres do Excel: a conversa abre vazia e a mensagem
  // vem da coluna Mensagem (ou das respostas rápidas do WhatsApp Business).
  { titulo: 'Abrir conversa', largura: 16, valor: (l) => (l.link ? 'Abrir' : ''), formula: (ref) => (ref('Link') ? `IF(${ref('Link')}="","",HYPERLINK(${ref('Link')},"Abrir"))` : null) },
  { titulo: 'Arquivo do vídeo', largura: 26, valor: (l) => l.arquivo },
  { titulo: 'Enviado', valor: () => '' },
  // 1, 2 e 3 antes do vídeo e da revista; 4 depois. A saudação muda com a hora em que a planilha é aberta.
  { titulo: 'Primeiro nome', largura: 14, valor: (l) => l.primeiroNome },
  { titulo: '1. Apresentação', largura: 60, valor: (l) => l.mensagem1,
    formula: (ref) => {
      const n = ref('Primeiro nome');
      return n ? `IF(HOUR(NOW())<12,"Bom dia",IF(HOUR(NOW())<18,"Boa tarde","Boa noite"))&", "&IF(${n}="","",${n}&", ")&"tudo bem? Aqui quem fala é o Rafael, diretor de captação do CASD, esse é o nosso novo número de contato."` : null;
    } },
  { titulo: '2. Antes do vídeo', largura: 60, valor: (l) => l.mensagem2 },
  { titulo: '3. Antes do vídeo', largura: 60, valor: (l) => l.mensagem3 },
  { titulo: '4. Depois do vídeo e da revista', largura: 50, valor: (l) => l.mensagem4 },
];

export function exportarListaDeEnvio(visoes: VisaoDoador[], ano: number, fichas: Ficha[]): Exportacao {
  const itens = listaDeEnvio(visoes, ano, fichas);
  return { setor: 'doadores', nome: `Lista de envio retrospectiva ${ano}`, abas: [1, 2].map((d) => ({ aba: `Dia ${d}`, colunas: COLUNAS, itens: itens.filter((l) => l.dia === d) })) };
}
