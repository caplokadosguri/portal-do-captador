'use client';

import { useEffect, useState } from 'react';
import { Carregando, SemAcesso } from '@/components/Cabecalho';
import Tela from '@/components/Tela';
import { Destaque } from '@/components/Vitrine';
import { Carteira, carregarCarteira } from '@/lib/carteira';
import { contatosParaCelular } from '@/lib/contatosCelular';
import { Ficha, lerFichas } from '@/lib/fichas';
import { podeVer, useMembro } from '@/lib/membro';
import { gerarPlanilha } from '@/lib/planilha';
import { decodificar } from '@/lib/relatorios';
import { exportarRetrospectiva } from '@/lib/retrospectiva';
import { exportarListaDeEnvio } from '@/lib/envioRetrospectiva';

// Retrospectiva do ano, separada da carteira: a planilha dos vídeos e os contatos para o celular da Captação.
// O relatório de fichas é lido só neste navegador (cartão, CPF, endereço e IP não são lidos) e nada é guardado.
// Passada a campanha, esta tela pode sair do portal sem mexer em mais nada.
export default function Retrospectiva() {
  const { carregando, membro, email } = useMembro();
  const [carteira, setCarteira] = useState<Carteira | null>(null);
  const [fichas, setFichas] = useState<Ficha[] | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    if (podeVer(membro, 'doadores')) carregarCarteira().then(setCarteira).catch((e: Error) => setAviso({ tipo: 'erro', texto: e.message }));
  }, [membro]);

  if (carregando) return <Carregando />;
  if (!membro || !podeVer(membro, 'doadores')) return <SemAcesso email={email} />;

  const hoje = carteira?.hoje ?? new Date().toISOString().slice(0, 10);
  const ano = Number(hoje.slice(0, 4));

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    const lido = lerFichas(decodificar(await arquivo.arrayBuffer()));
    if (lido.faltando.length) { setFichas(null); return setAviso({ tipo: 'erro', texto: `Não é o relatório de fichas (falta: ${lido.faltando.join(', ')}).` }); }
    setFichas(lido.fichas);
    setAviso({ tipo: 'ok', texto: `${lido.fichas.length} fichas lidas.` });
  }

  function baixarContatos() {
    const r = contatosParaCelular(carteira?.visoes ?? [], hoje, fichas ?? []);
    const url = URL.createObjectURL(new Blob([r.vcf], { type: 'text/vcard;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `Contatos doadores CASD ${hoje}.vcf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    const partes = Object.entries(r.porStatus).sort().map(([k, n]) => `${n} ${k}`).join(' · ');
    setAviso({ tipo: 'ok', texto: `${r.total} contatos (${r.doPortal} do portal${fichas ? `, ${r.soNasFichas} só nas fichas` : ''}). ${partes}.` });
  }

  return (
    <Tela membro={membro}>
      <Destaque rotulo="Campanha de fim de ano" titulo={`Retrospectiva ${ano}`} cor="#F9B341" meta={carteira ? [`${carteira.visoes.length} doadores no portal`] : ['Carregando…']} />
      <div className="miolo pilha" style={{ gap: 16, maxWidth: 640 }}>
        <label className="campo">
          1. Relatório de fichas da Trackmob (.csv)
          <input type="file" accept=".csv,text/csv" onChange={escolher} />
        </label>
        {aviso && <p className={`aviso ${aviso.tipo}`} role="status">{aviso.texto}</p>}
        <div className="linha" style={{ gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="botao" disabled={!carteira || !fichas}
            onClick={() => carteira && fichas && gerarPlanilha(exportarRetrospectiva(carteira.visoes, ano, fichas))}>
            2. Planilha dos vídeos (.xlsx)
          </button>
          <button type="button" className="botao" disabled={!carteira} onClick={baixarContatos}>
            3. Contatos para o celular (.vcf)
          </button>
          <button type="button" className="botao" disabled={!carteira || !fichas}
            title="Quem recebe em cada dia, com nome, número, link da conversa e mensagem. Só para a Captação: não entregar ao Claude dos vídeos."
            onClick={() => carteira && fichas && gerarPlanilha(exportarListaDeEnvio(carteira.visoes, ano, fichas))}>
            4. Lista de envio (.xlsx)
          </button>
        </div>
        <p className="suave pequeno" style={{ margin: 0 }}>A planilha dos vídeos vai para o Claude do CASD. A lista de envio tem nomes e números: fica só com a Captação.</p>
      </div>
    </Tela>
  );
}
