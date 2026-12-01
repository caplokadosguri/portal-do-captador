'use client';

import { CSSProperties, useCallback, useEffect, useMemo, useState } from 'react';
import { Carregando, SemAcesso } from '@/components/Cabecalho';
import FichaDoador from '@/components/FichaDoador';
import Tela from '@/components/Tela';
import { Carteira, carregarCarteira } from '@/lib/carteira';
import { formatarData } from '@/lib/contato';
import { contarEstados, ESTADOS_MARCO, EstadoMarco, marcosDoDoador, MarcoDoMapa } from '@/lib/mapaCheckpoints';
import { podeVer, useMembro } from '@/lib/membro';
import { INICIO_DOS_CONTATOS } from '@/lib/plano';
import { desistiu } from '@/lib/recuperacao';
import { NOME_SITUACAO } from '@/lib/situacao';

const COR_ESTADO = Object.fromEntries(ESTADOS_MARCO.map((e) => [e.estado, e.cor])) as Record<EstadoMarco, string>;
const ROTULO_ESTADO = Object.fromEntries(ESTADOS_MARCO.map((e) => [e.estado, e.rotulo])) as Record<EstadoMarco, string>;
const ICONE: Record<EstadoMarco, string> = { enviado: '✓', nao_enviado: '✕', pendente: '!', dispensado: '–', proximo: '→', antes: '' };

type Filtro = 'todos' | 'nao_enviado' | 'pendente' | 'enviado';
type Ordem = 'nome' | 'proximo' | 'tempo';

function tempo(meses: number): string {
  const anos = Math.floor(meses / 12), resto = meses % 12;
  if (!meses) return 'menos de 1 mês';
  if (!anos) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
  return `${anos} ${anos === 1 ? 'ano' : 'anos'}${resto ? ` e ${resto} ${resto === 1 ? 'mês' : 'meses'}` : ''}`;
}

const dataCurta = (d: string) => formatarData(d).replace(/\/(\d{2})(\d{2})$/, '/$2');

function ChipMarco({ m }: { m: MarcoDoMapa }) {
  const titulo = `${m.checkpoint.nome} em ${formatarData(m.data)} · ${ROTULO_ESTADO[m.estado]}${m.enviadoEm ? ` em ${formatarData(m.enviadoEm)}` : ''}`;
  return (
    <span className={`chip-marco ${m.estado}`} style={{ '--cor-marco': COR_ESTADO[m.estado] } as CSSProperties} title={titulo}>
      <span aria-hidden="true">{ICONE[m.estado]}</span> {m.checkpoint.nome} · {dataCurta(m.enviadoEm ?? m.data)}
    </span>
  );
}

export default function Checkpoints() {
  const { carregando, membro, email } = useMembro();
  const [carteira, setCarteira] = useState<Carteira | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [ordem, setOrdem] = useState<Ordem>('nome');
  const [aberto, setAberto] = useState<string | null>(null);

  const recarregar = useCallback(() => carregarCarteira().then(setCarteira).catch((e: Error) => setErro(e.message)), []);
  useEffect(() => {
    if (podeVer(membro, 'doadores')) recarregar();
  }, [membro, recarregar]);

  const linhas = useMemo(() => {
    if (!carteira) return [];
    return carteira.visoes
      .filter((v) => v.inicio && v.plano && !desistiu(v.recuperado))
      .map((v) => {
        const marcos = marcosDoDoador(v.inicio!, carteira.hoje, v.mensagensDoPlano, v.dispensados);
        return { v, marcos, conta: contarEstados(marcos), proximo: marcos.at(-1)! };
      });
  }, [carteira]);

  const total = useMemo(() => {
    const t = { antes: 0, enviado: 0, dispensado: 0, nao_enviado: 0, pendente: 0, proximo: 0 };
    for (const l of linhas) for (const k of Object.keys(t) as EstadoMarco[]) t[k] += l.conta[k];
    return t;
  }, [linhas]);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const nome = (l: (typeof linhas)[number]) => l.v.doador.nome ?? '';
    return linhas
      .filter((l) => (q.length < 2 || [l.v.doador, ...l.v.vinculados].some((d) => `${d.nome ?? ''} ${d.email ?? ''}`.toLowerCase().includes(q))))
      .filter((l) => filtro === 'todos' || l.conta[filtro] > 0)
      .sort((a, b) =>
        ordem === 'proximo' ? a.proximo.data.localeCompare(b.proximo.data)
          : ordem === 'tempo' ? (b.v.plano?.mesesDeDoacao ?? 0) - (a.v.plano?.mesesDeDoacao ?? 0)
            : nome(a).localeCompare(nome(b), 'pt-BR'));
  }, [linhas, busca, filtro, ordem]);

  if (carregando) return <Carregando />;
  if (!membro || !podeVer(membro, 'doadores')) return <SemAcesso email={email} />;

  const visaoAberta = carteira?.visoes.find((v) => v.doador.id === aberto) ?? null;
  const FILTROS: [Filtro, string, number][] = [
    ['todos', 'Todos', linhas.length],
    ['nao_enviado', 'Com não enviados', linhas.filter((l) => l.conta.nao_enviado).length],
    ['pendente', 'Com pendentes', linhas.filter((l) => l.conta.pendente).length],
    ['enviado', 'Com enviados', linhas.filter((l) => l.conta.enviado).length],
  ];

  return (
    <Tela membro={membro}>
      <main className="pagina pilha pagina-escura" style={{ gap: 16, maxWidth: 1280 }}>
        <h1 style={{ fontSize: 28, margin: 0 }}>Checkpoints dos doadores recorrentes</h1>
        {erro && <p className="aviso erro">Erro ao carregar: {erro}</p>}
        {!carteira && !erro && <p className="suave">Carregando…</p>}

        {carteira && <>
          <div className="numeros">
            <div className="numero"><strong>{linhas.length}</strong><span>Recorrentes</span></div>
            {(['enviado', 'nao_enviado', 'pendente', 'dispensado'] as EstadoMarco[]).map((e) => (
              <div key={e} className="numero" style={{ borderColor: COR_ESTADO[e] }}>
                <strong style={{ color: COR_ESTADO[e] }}>{total[e]}</strong><span>{ROTULO_ESTADO[e]}</span>
              </div>
            ))}
            <div className="numero" title={`Marcos que já tinham passado quando os contatos pelo portal começaram (${formatarData(INICIO_DOS_CONTATOS)})`}>
              <strong className="suave">{total.antes}</strong><span>Antes do processo</span>
            </div>
          </div>

          <div className="linha" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="campo" style={{ flex: '1 1 220px', maxWidth: 320 }}>
              <span className="sr">Buscar doador</span>
              <input type="search" placeholder="Buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </label>
            <div className="chips" role="group" aria-label="Filtrar">
              {FILTROS.map(([f, nome, n]) => (
                <button key={f} type="button" className={`chip-filtro${filtro === f ? ' ativo' : ''}`} onClick={() => setFiltro(f)}
                  style={f !== 'todos' ? ({ '--cor-chip': COR_ESTADO[f] } as CSSProperties) : undefined}>
                  {nome} ({n})
                </button>
              ))}
            </div>
            <label className="campo" style={{ marginLeft: 'auto' }}>
              <span className="sr">Ordenar</span>
              <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
                <option value="nome">Ordenar por nome</option>
                <option value="proximo">Por próximo marco</option>
                <option value="tempo">Por tempo de doação</option>
              </select>
            </label>
          </div>

          <div className="tabela-rolagem">
            <table className="tabela tabela-marcos">
              <thead>
                <tr>
                  <th>Doador</th>
                  <th>Mensal desde</th>
                  <th>Tempo</th>
                  <th title="Marcos que já tinham passado quando os contatos pelo portal começaram">Antes</th>
                  <th>Checkpoints</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map(({ v, marcos, conta }) => (
                  <tr key={v.doador.id}>
                    <td>
                      <button type="button" className="botao-link" onClick={() => setAberto(v.doador.id)}>{v.doador.nome ?? 'Sem nome'}</button>
                      {v.situacao !== 'em_dia' && <div className="pequeno suave">{NOME_SITUACAO[v.situacao]}</div>}
                    </td>
                    <td className="pequeno">{formatarData(v.inicio)}</td>
                    <td className="pequeno" style={{ whiteSpace: 'nowrap' }}>{tempo(v.plano!.mesesDeDoacao)}</td>
                    <td className="pequeno suave">{conta.antes || '—'}</td>
                    <td>
                      <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {marcos.filter((m) => m.estado !== 'antes').map((m) => <ChipMarco key={m.data} m={m} />)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visiveis.length === 0 && <p className="vazio">Ninguém aqui.</p>}
          </div>
        </>}
      </main>

      {visaoAberta && carteira && (
        <FichaDoador
          key={visaoAberta.doador.id}
          visao={visaoAberta}
          modelos={carteira.modelos}
          dadosDe={carteira.dadosDe}
          hoje={carteira.hoje}
          nomeMembro={membro.nome}
          origem="checkpoints"
          aoFechar={() => setAberto(null)}
          aoSalvar={recarregar}
        />
      )}
    </Tela>
  );
}
