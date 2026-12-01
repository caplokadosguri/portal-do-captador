// Tabela de checkpoints: cada doador recorrente com os marcos do plano e o que aconteceu em cada um.
import { Checkpoint, DIAS_MARCO_ATRASADO, DIAS_MARCO_PROXIMO, INICIO_DOS_CONTATOS } from './plano';
import { checkpointDoIndice } from './situacao';
import { diasEntre, somarMeses } from './texto';

export type EstadoMarco = 'antes' | 'enviado' | 'dispensado' | 'nao_enviado' | 'pendente' | 'proximo';

export const ESTADOS_MARCO: { estado: EstadoMarco; rotulo: string; cor: string }[] = [
  { estado: 'enviado', rotulo: 'Enviado', cor: '#3FA66B' },
  { estado: 'nao_enviado', rotulo: 'Não enviado', cor: '#E5533D' },
  { estado: 'pendente', rotulo: 'Pendente', cor: '#F9B341' },
  { estado: 'dispensado', rotulo: 'Dispensado', cor: '#8E9CA3' },
  { estado: 'proximo', rotulo: 'Próximo', cor: '#4FB3D6' },
  { estado: 'antes', rotulo: 'Antes do processo', cor: '#4A5F68' },
];

export interface MarcoDoMapa {
  checkpoint: Checkpoint;
  data: string;
  estado: EstadoMarco;
  /** Data da mensagem do plano que cobriu este marco. */
  enviadoEm?: string;
}

/** Marcos antes desta data já tinham passado da fileira quando os contatos pelo portal começaram. */
export const LIMITE_ANTES_DO_PROCESSO = somarDias(INICIO_DOS_CONTATOS, -DIAS_MARCO_ATRASADO);

/**
 * Todos os marcos do doador desde o início do plano até o próximo, com o estado de cada um.
 * Uma mensagem do plano cobre o marco se foi enviada entre DIAS_MARCO_PROXIMO dias antes dele
 * e DIAS_MARCO_PROXIMO dias antes do marco seguinte.
 */
export function marcosDoDoador(inicio: string, hoje: string, mensagens: string[], dispensados: Iterable<string>): MarcoDoMapa[] {
  const datasMsg = mensagens.map((m) => m.slice(0, 10)).sort();
  const dispensa = new Set(dispensados);
  const marcos: MarcoDoMapa[] = [];
  for (let i = 0; ; i++) {
    const checkpoint = checkpointDoIndice(i);
    const data = somarMeses(inicio, checkpoint.meses);
    const seguinte = somarMeses(inicio, checkpointDoIndice(i + 1).meses);
    const de = somarDias(data, -DIAS_MARCO_PROXIMO), ate = somarDias(seguinte, -DIAS_MARCO_PROXIMO);
    const enviadoEm = datasMsg.find((m) => m >= de && m < ate);
    let estado: EstadoMarco;
    if (enviadoEm) estado = 'enviado';
    else if (dispensa.has(data)) estado = 'dispensado';
    else if (data > hoje) estado = 'proximo';
    else if (data < LIMITE_ANTES_DO_PROCESSO) estado = 'antes';
    else if (diasEntre(data, hoje) <= DIAS_MARCO_ATRASADO) estado = 'pendente';
    else estado = 'nao_enviado';
    marcos.push({ checkpoint, data, estado, ...(enviadoEm ? { enviadoEm } : {}) });
    if (data > hoje) return marcos;
  }
}

function somarDias(dataIso: string, dias: number): string {
  const d = new Date(`${dataIso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Quantos marcos em cada estado. */
export function contarEstados(marcos: MarcoDoMapa[]): Record<EstadoMarco, number> {
  const r = { antes: 0, enviado: 0, dispensado: 0, nao_enviado: 0, pendente: 0, proximo: 0 };
  for (const m of marcos) r[m.estado]++;
  return r;
}
