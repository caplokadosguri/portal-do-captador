// Lista de envio da retrospectiva: quem recebe em cada dia, na mesma ordem e divisão do script dos vídeos
// (todos os mensais e depois a doação única, em ordem alfabética; --dia 1, 2 e 3 = cada terço).
// Traz o nome completo, o número, um link que abre a conversa no WhatsApp e a mensagem de cada um. Só para a Captação:
// esta planilha NÃO vai para o Claude que gera os vídeos.
import type { VisaoDoador } from './carteira';
import type { Coluna, Exportacao } from './planilha';
import type { Ficha } from './fichas';
import { formatarCelular, numeroParaWhatsApp, telefoneInternacional } from './contato';
import { retrospectivaCompleta } from './retrospectiva';

export function mensagemDeEnvio(tipo: 'mensal' | 'pontual', situacao: string, nome: string): string {
  const oi = `Oi, ${nome || 'tudo bem'}! Aqui é o Rafael, diretor de Captação do CASD.`;
  if (tipo === 'mensal' && situacao === 'em dia')
    return `${oi} Preparamos um vídeo só seu, com a sua história com a gente em 2026. Logo abaixo vai o nosso Relatório Anual, com tudo o que a sua doação ajudou a construir neste ano. Obrigado por estar com a gente todo mês. Que 2027 venha com ainda mais sonhos realizados!`;
  if (tipo === 'mensal')
    return `${oi} Preparamos um vídeo só seu, com a sua parte na nossa história em 2026, e logo abaixo vai o Relatório Anual. Cada mês em que você esteve com a gente fez diferença para os nossos alunos. Se a doação parou por causa do cartão, ou se quiser voltar em 2027, é só me responder aqui que eu te ajudo. Obrigado por tudo!`;
  return `${oi} Você fez parte do nosso 2026, e preparamos um vídeo só seu para agradecer. Logo abaixo vai o Relatório Anual, com o que conquistamos juntos neste ano. Muito obrigado por acreditar no CASD!`;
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
  mensagem: string;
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
  const tam = Math.max(1, Math.ceil(todos.length / 3));
  return todos.map(({ l, tipo, email }, i) => {
    const v = porCodigo.get(l.codigo);
    const minhas = fichasDe.get(email) ?? [];
    const cadastros = v ? [v.doador, ...(v.vinculados ?? [])] : [];
    const numero = cadastros.map((d) => numeroParaWhatsApp(d)).find(Boolean) ?? minhas.map((f) => f.telefone).find(Boolean) ?? null;
    const mensagem = mensagemDeEnvio(tipo, l.situacao, l.primeiroNome);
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
      mensagem,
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
  { titulo: 'Mensagem', largura: 60, valor: (l) => l.mensagem },
];

export function exportarListaDeEnvio(visoes: VisaoDoador[], ano: number, fichas: Ficha[]): Exportacao {
  const itens = listaDeEnvio(visoes, ano, fichas);
  return { setor: 'doadores', nome: `Lista de envio retrospectiva ${ano}`, abas: [1, 2, 3].map((d) => ({ aba: `Dia ${d}`, colunas: COLUNAS, itens: itens.filter((l) => l.dia === d) })) };
}
