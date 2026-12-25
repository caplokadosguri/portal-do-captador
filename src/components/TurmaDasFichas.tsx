'use client';

import { useState } from 'react';
import { decodificar } from '@/lib/relatorios';
import { buscarTudo, supabase } from '@/lib/supabase/cliente';
import { resumirRespostas, SituacaoTurma, turmasDasFichas } from '@/lib/turmaInformada';
import { turmaCurta } from '@/lib/wikita';

interface Linha {
  doadorId: string;
  nome: string;
  resposta: string;
  situacao: SituacaoTurma;
  parente: boolean;
  turma: string;
  marcar: boolean;
}

const GRUPO: Record<string, string> = {
  sugerido: 'Turma já formada',
  parente: 'Fala em filho, pai, membro…',
  estudando: 'Turma ainda no ITA',
  'sem-numero': 'Sem número de turma',
};
const grupoDe = (l: Linha) => (l.parente ? 'parente' : l.situacao === 'formado' ? 'sugerido' : l.situacao);

// Marca iteanos pela turma que o doador escreveu no formulário de doação (relatório de fichas).
// O arquivo é lido só neste navegador; o portal guarda apenas a marcação e a turma de quem for confirmado.
export default function TurmaDasFichas() {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [resumo, setResumo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    setAviso(null); setLinhas(null); setResumo('Lendo o arquivo…');
    const { respostas, semEmail } = turmasDasFichas(decodificar(await arquivo.arrayBuffer()));
    if (semEmail) { setResumo(null); return setAviso({ tipo: 'erro', texto: 'Não achei a coluna “Email”. É o relatório de fichas?' }); }
    if (!respostas.size) { setResumo(null); return setAviso({ tipo: 'erro', texto: 'Nenhuma resposta no campo Turma ITA.' }); }
    try {
      const sb = supabase();
      const [doadores, marcados] = await Promise.all([
        buscarTudo<{ id: string; nome: string | null; email: string | null }>((a, b) => sb.from('doadores').select('id,nome,email').order('id').range(a, b)),
        buscarTudo<{ doador_id: string }>((a, b) => sb.from('relacionamento').select('doador_id').eq('iteano', true).order('doador_id').range(a, b)),
      ]);
      const ja = new Set(marcados.map((m) => m.doador_id));
      const anoAtual = new Date().getFullYear();
      const novas: Linha[] = [];
      let jaMarcados = 0, foraDoPortal = 0;
      for (const [email, lista] of respostas) {
        const donos = doadores.filter((d) => (d.email ?? '').trim().toLowerCase() === email);
        if (!donos.length) { foraDoPortal++; continue; }
        const r = resumirRespostas(lista, anoAtual);
        for (const d of donos) {
          if (ja.has(d.id)) { jaMarcados++; continue; }
          novas.push({
            doadorId: d.id, nome: d.nome ?? '(sem nome)', resposta: lista.join(' · '), situacao: r.situacao, parente: r.parente,
            turma: r.ano ? turmaCurta(r.ano) : '', marcar: r.sugerir,
          });
        }
      }
      const ordem = ['sugerido', 'parente', 'estudando', 'sem-numero'];
      novas.sort((a, b) => ordem.indexOf(grupoDe(a)) - ordem.indexOf(grupoDe(b)) || a.nome.localeCompare(b.nome));
      setLinhas(novas);
      setResumo(`${respostas.size} e-mails com turma · ${novas.length} para conferir · ${jaMarcados} já marcados · ${foraDoPortal} fora do portal.`);
    } catch (err) {
      setResumo(null);
      setAviso({ tipo: 'erro', texto: `Não deu para ler os doadores: ${(err as Error).message}` });
    }
  }

  async function salvar() {
    if (!linhas) return;
    const escolhidos = linhas.filter((l) => l.marcar);
    setSalvando(true);
    const registros = escolhidos.map((l) => ({ doador_id: l.doadorId, iteano: true, turma_ita: l.turma.trim() || null }));
    for (let i = 0; i < registros.length; i += 200) {
      const { error } = await supabase().from('relacionamento').upsert(registros.slice(i, i + 200));
      if (error) {
        setSalvando(false);
        return setAviso({ tipo: 'erro', texto: `Parou no ${i + 1}º: ${error.message}` });
      }
    }
    setSalvando(false);
    setAviso({ tipo: 'ok', texto: `${registros.length} doadores marcados como “Do ITA”.` });
    const salvos = new Set(escolhidos.map((l) => l.doadorId));
    setLinhas(linhas.filter((l) => !salvos.has(l.doadorId)));
  }

  const mudar = (id: string, m: Partial<Linha>) => setLinhas((ls) => ls && ls.map((l) => (l.doadorId === id ? { ...l, ...m } : l)));
  const marcados = linhas?.filter((l) => l.marcar).length ?? 0;
  const grupos = linhas ? Object.keys(GRUPO).map((g) => ({ g, itens: linhas.filter((l) => grupoDe(l) === g) })).filter((x) => x.itens.length) : [];

  return (
    <section className="pilha" style={{ gap: 12 }}>
      <h2 style={{ fontSize: 22, margin: 0 }}>Pela turma do relatório de fichas</h2>
      <label className="campo">
        Relatório de fichas (.csv)
        <input type="file" accept=".csv,text/csv" onChange={escolher} />
      </label>
      {aviso && <p className={`aviso ${aviso.tipo}`}>{aviso.texto}</p>}
      {resumo && <p className="pequeno" role="status">{resumo}</p>}

      {grupos.map(({ g, itens }) => (
        <div key={g} className="pilha" style={{ gap: 6 }}>
          <div className="linha" style={{ gap: 10, alignItems: 'baseline' }}>
            <h3 style={{ fontSize: 17, margin: 0 }}>{GRUPO[g]} ({itens.length})</h3>
            <button type="button" className="botao-link pequeno" onClick={() => itens.forEach((l) => mudar(l.doadorId, { marcar: !itens.every((x) => x.marcar) }))}>
              {itens.every((x) => x.marcar) ? 'Desmarcar todos' : 'Marcar todos'}
            </button>
          </div>
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Marcar</th><th>Doador</th><th>Escreveu</th><th>Turma</th></tr></thead>
              <tbody>
                {itens.map((l) => (
                  <tr key={l.doadorId}>
                    <td><input type="checkbox" aria-label={`Marcar ${l.nome}`} checked={l.marcar} onChange={(e) => mudar(l.doadorId, { marcar: e.target.checked })} /></td>
                    <td>{l.nome}</td>
                    <td className="suave">{l.resposta}</td>
                    <td><input aria-label="Turma" value={l.turma} onChange={(e) => mudar(l.doadorId, { turma: e.target.value })} style={{ width: 70 }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {linhas && linhas.length > 0 && (
        <div className="linha" style={{ gap: 10 }}>
          <button type="button" className="botao" onClick={salvar} disabled={!marcados || salvando}>
            {salvando ? 'Salvando…' : `Marcar ${marcados} como “Do ITA”`}
          </button>
        </div>
      )}
      {linhas && linhas.length === 0 && <p className="suave">Nenhum doador novo para conferir.</p>}
    </section>
  );
}
