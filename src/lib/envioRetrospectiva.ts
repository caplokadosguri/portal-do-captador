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
  return `${saudacao}, ${nome ? `${nome}, ` : ''}tudo bem? Me chamo Rafael e sou o diretor de captação do CASD, esse é o nosso novo número de contato.`;
}

export function textoDoVideo(tratamento: string, ano = 2026): string {
  const doador = tratamento === 'f' ? 'doadora' : tratamento === 'm' ? 'doador' : 'doador(a)';
  return `Para finalizar o ano com chave de ouro e como forma de agradecimento pelo seu apoio ao longo de ${ano}, queremos recordar com você tudo o que foi feito no CASD ao longo desses 12 meses e como você foi parte essencial disso.\n\nPor isso, fizemos um vídeo de retrospectiva do seu ano como ${doador} e produzimos a nossa revista anual, para mostrar para onde seu apoio foi.`;
}

/** Depois do vídeo e da revista: a mesma frase final do vídeo. */
export function mensagemFinal(situacao: string, ano = 2026): string {
  const fim = situacao === 'em dia' ? 'continuar contando com você' : situacao === 'inadimplente' || situacao === 'parou' ? 'poder voltar a contar com você' : 'poder contar com você';
  return `Em nome de todo o CASD, esperamos ${fim} em ${ano + 1}.`;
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
      mensagem2: textoDoVideo(l.tratamento, ano),
      mensagem3: mensagemFinal(l.situacao, ano),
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
  // 1 e 2 antes do vídeo e da revista; 3 depois. A saudação muda com a hora em que a planilha é aberta.
  { titulo: 'Primeiro nome', largura: 14, valor: (l) => l.primeiroNome },
  { titulo: '1. Apresentação', largura: 60, valor: (l) => l.mensagem1,
    formula: (ref) => {
      const n = ref('Primeiro nome');
      return n ? `IF(HOUR(NOW())<12,"Bom dia",IF(HOUR(NOW())<18,"Boa tarde","Boa noite"))&", "&IF(${n}="","",${n}&", ")&"tudo bem? Me chamo Rafael e sou o diretor de captação do CASD, esse é o nosso novo número de contato."` : null;
    } },
  { titulo: '2. Antes do vídeo', largura: 60, valor: (l) => l.mensagem2 },
  { titulo: '3. Depois do vídeo e da revista', largura: 50, valor: (l) => l.mensagem3 },
];

export function exportarListaDeEnvio(visoes: VisaoDoador[], ano: number, fichas: Ficha[]): Exportacao {
  const itens = listaDeEnvio(visoes, ano, fichas);
  return { setor: 'doadores', nome: `Lista de envio retrospectiva ${ano}`, abas: [1, 2].map((d) => ({ aba: `Dia ${d}`, colunas: COLUNAS, itens: itens.filter((l) => l.dia === d) })) };
}
