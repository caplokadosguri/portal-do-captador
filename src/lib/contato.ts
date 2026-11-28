// Ferramentas de contato: link de WhatsApp com mensagem pronta e arquivo de contato (.vcf).

/** Só dígitos, com DDI 55 quando o número for brasileiro sem DDI. */
export function telefoneInternacional(celular: string | null): string | null {
  if (!celular) return null;
  const d = celular.replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  return null;
}

/** Celular para leitura: (12) 99999-0000. Se não reconhecer o formato, devolve como veio. */
export function formatarCelular(celular: string | null): string | null {
  if (!celular?.trim()) return null;
  const tel = telefoneInternacional(celular);
  if (!tel) return celular.trim();
  const d = tel.slice(2);
  return `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`;
}

export function linkWhatsApp(celular: string | null, mensagem: string): string | null {
  const tel = telefoneInternacional(celular);
  if (!tel) return null;
  return `https://wa.me/${tel}?text=${encodeURIComponent(mensagem)}`;
}

/** Troca {nome}, {valor} e {meses} pelos dados do doador. */
export interface DadosDaMensagem {
  nome?: string | null;
  valor?: number | null;
  meses?: number | null;
  /** Quem envia (primeiro nome do membro). */
  membro?: string | null;
  /** Brinde do marco; sem brinde definido, "um presente". */
  brinde?: string | null;
  /** Tempo de doação por extenso, ex.: "1 ano e meio". */
  tempo?: string | null;
  /** "Bom dia", "Boa tarde" ou "Boa noite". */
  saudacao?: string | null;
  /** Apelido do ITA (na falta, o primeiro nome). */
  apelido?: string | null;
}

/** "1 ano e meio" -> "seu 1 ano e meio"; "2 anos" -> "seus 2 anos"; "6 meses" -> "seus 6 meses". */
export function comPossessivo(tempo: string): string {
  const t = tempo.trim();
  if (!t) return '';
  return `${/^1\s/.test(t) ? 'seu' : 'seus'} ${t}`;
}

export function preencherModelo(modelo: string, dados: DadosDaMensagem): string {
  const primeiro = (s: string | null | undefined) => (s ?? '').trim().split(/\s+/)[0] || '';
  const tempo = dados.tempo ?? (dados.meses == null ? '' : `${dados.meses} meses`);
  const valor = dados.valor == null ? '' : dados.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  return modelo
    .replaceAll('{nome}', primeiro(dados.nome))
    .replaceAll('{valor}', valor)
    .replaceAll('{meses}', dados.meses == null ? '' : String(dados.meses))
    .replaceAll('{membro}', primeiro(dados.membro) || 'a equipe')
    .replaceAll('{brinde}', dados.brinde?.trim() || 'um presente')
    .replaceAll('{saudacao}', dados.saudacao ?? 'Olá')
    .replaceAll('{apelido}', dados.apelido?.trim() || primeiro(dados.nome))
    .replaceAll('{seu_tempo}', comPossessivo(tempo))
    .replaceAll('{tempo}', tempo);
}

function escaparVcf(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
}

/** Nome na agenda: "Nome - Doador", ou com etiqueta e data ("Nome - Checkpoint - 17/11"). */
export function nomeNaAgenda(nome: string | null, etiqueta = 'Doador', data?: string): string {
  return [(nome ?? '').trim() || 'Doador CASD', etiqueta, data].filter(Boolean).join(' - ');
}

type ComNumeros = { celular: string | null; telefone?: string | null };

/**
 * Números do doador sem repetição: se Celular e Telefone forem o mesmo número, fica um só.
 * O celular vem primeiro.
 */
export function numerosDoDoador(d: ComNumeros): { rotulo: string; numero: string; internacional: string | null }[] {
  const lista: { rotulo: string; numero: string; internacional: string | null }[] = [];
  for (const [rotulo, n] of [['Celular', d.celular], ['Telefone', d.telefone]] as const) {
    if (!n?.trim()) continue;
    const internacional = telefoneInternacional(n);
    if (lista.some((x) => (x.internacional ?? x.numero) === (internacional ?? n.trim()))) continue;
    lista.push({ rotulo, numero: n.trim(), internacional });
  }
  return lista;
}

/** Número para o WhatsApp: o primeiro com cara de celular (9 dígitos começando com 9); senão, o primeiro válido. */
export function numeroParaWhatsApp(d: ComNumeros): string | null {
  const validos = numerosDoDoador(d).filter((x) => x.internacional);
  const celular = validos.find((x) => /^55\d{2}9\d{8}$/.test(x.internacional!));
  return (celular ?? validos[0])?.numero ?? null;
}

export function vcard(d: { nome: string | null; celular: string | null; telefone?: string | null; email: string | null }, etiqueta = 'Doador', data?: string): string {
  const tels = numerosDoDoador(d).map((x) => x.internacional).filter(Boolean);
  const nome = escaparVcf(nomeNaAgenda(d.nome, etiqueta, data));
  const linhas = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    // O nome traz a etiqueta para reconhecer a conversa no WhatsApp.
    `N:;${nome};;;`,
    `FN:${nome}`,
    ...tels.map((t, i) => `TEL;TYPE=${i === 0 ? 'CELL' : 'VOICE'}:+${t}`),
    d.email ? `EMAIL:${escaparVcf(d.email)}` : null,
    'NOTE:Doador CASD',
    'END:VCARD',
  ];
  return linhas.filter(Boolean).join('\r\n') + '\r\n';
}

export function formatarReais(v: number | null): string {
  return v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatarData(iso: string | null): string {
  if (!iso) return '—';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

// Tipos de contato: cada conversa fica registrada com o motivo, para o histórico
// separar cobrança de aniversário, plano, convites etc.
export type MotivoContato = 'cobranca' | 'plano' | 'aniversario' | 'pontual' | 'lead' | 'outro';

export const MOTIVOS_CONTATO: { valor: MotivoContato; rotulo: string; cor: string }[] = [
  { valor: 'cobranca', rotulo: 'Cobrança', cor: '#E07B39' },
  { valor: 'plano', rotulo: 'Plano de doadores', cor: '#8E6CD1' },
  { valor: 'aniversario', rotulo: 'Aniversário', cor: '#F06FA8' },
  { valor: 'pontual', rotulo: 'Convite (pontual)', cor: '#3192B3' },
  { valor: 'lead', rotulo: 'Convite (cadastro)', cor: '#5DA9D6' },
  { valor: 'outro', rotulo: 'Outro', cor: '#8E9CA3' },
];

/** Motivo do contato pelo modelo de mensagem usado. */
/** Mensagem de pagamento em atraso pelo meio de pagamento: Pix, boleto ou cartão. */
export function modeloDeCobranca(meio: string | null | undefined): string {
  const m = (meio ?? '').toLowerCase();
  if (m.includes('pix')) return 'cobranca_pix';
  if (m.includes('boleto')) return 'cobranca_boleto';
  return 'cobranca';
}

export function motivoDoModelo(chave: string): MotivoContato {
  if (chave.startsWith('cobranca') || chave === 'cartao_vencido') return 'cobranca';
  if (chave === 'aniversario') return 'aniversario';
  if (chave === 'pontual_convite') return 'pontual';
  if (chave === 'lead_convite') return 'lead';
  if (['boas_vindas', 'renovacao_1', 'meses_6', 'ano_1', 'semestral', 'checkpoint'].includes(chave)) return 'plano';
  return 'outro';
}
