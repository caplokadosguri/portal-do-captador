'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Carregando, SemAcesso } from '@/components/Cabecalho';
import FichaDoador from '@/components/FichaDoador';
import Tela from '@/components/Tela';
import { Card, Destaque, Ferramentas, Fileira } from '@/components/Vitrine';
import { contatosDaFileira } from '@/lib/agenda';
import { diasAteAniversario, rotuloAniversario } from '@/lib/aniversario';
import { Carteira, carregarCarteira, montarFileiras, VisaoDoador } from '@/lib/carteira';
import { formatarData, formatarReais } from '@/lib/contato';
import { exportarCarteira } from '@/lib/exportacoes';
import { exportarRetrospectiva } from '@/lib/retrospectiva';
import { lerFichas } from '@/lib/fichas';
import { contatosParaCelular } from '@/lib/contatosCelular';
import { decodificar } from '@/lib/relatorios';
import { gerarPlanilha } from '@/lib/planilha';
import { desistiu, resumoRecuperacao, voltouAPagar } from '@/lib/recuperacao';
import { DIAS_PARA_CONFERIR } from '@/lib/plano';
import { diasEntre } from '@/lib/texto';
import { podeVer, useMembro } from '@/lib/membro';
import { supabase } from '@/lib/supabase/cliente';
import { NOME_SITUACAO, Situacao } from '@/lib/situacao';

const COR: Record<Situacao, string> = {
  em_dia: '#3FA66B',
  atraso_1: '#F9B341',
  atraso_2: '#E07B39',
  atraso_3: '#C0564A',
  pontual: '#3192B3',
  cancelado: '#6B7F88',
  sem_dados: '#6B7F88',
  sem_doacao: '#6B7F88',
};

const COR_FILEIRA: Record<string, string> = {
  atencao: '#E5533D', aniversarios: '#F06FA8', atraso_1: COR.atraso_1, atraso_2: COR.atraso_2, atraso_3: COR.atraso_3,
  checkpoints: '#8E6CD1', voltaram: '#3FA66B', pontuais: COR.pontual, cadastros: '#5DA9D6', em_dia: COR.em_dia, cancelado: COR.cancelado,
};

function textoDoMarco({ checkpoint: c, dias, data }: NonNullable<VisaoDoador['marco']>): string {
  if (dias < 0) return `${c.nome} · atrasado há ${-dias} ${dias === -1 ? 'dia' : 'dias'}`;
  if (dias === 0) return `${c.nome} · hoje`;
  return `${c.nome} em ${formatarData(data)}`;
}

function detalhe(v: VisaoDoador, hoje: string, chave?: string): string {
  if (v.rel?.status_conversa === 'nova_mensagem') return 'Nova mensagem';
  if (chave === 'checkpoints' && v.marco) return textoDoMarco(v.marco);
  const { nascimento_dia: dia, nascimento_mes: mes } = v.doador;
  if (dia && mes && (diasAteAniversario(dia, mes, hoje) ?? 99) <= 6) return `🎂 Aniversário ${rotuloAniversario(dia, mes, hoje)}`;
  if (v.falha?.motivo === 'atualizar_cartao') return 'Cartão precisa ser atualizado';
  if (v.falha?.motivo === 'lembrete') return 'Falta de saldo ou limite';
  if (v.brindeDevido && v.brinde?.status !== 'entregue') return `Brinde: ${v.brindeDevido.nome}`;
  if (voltouAPagar(v, hoje)) return `Cobrado em ${formatarData(v.ultimaCobranca!.slice(0, 10))} · voltou a pagar`;
  if (desistiu(v.recuperado)) return `Pediu para parar em ${formatarData(v.recuperado!.recuperado_em)}`;
  if (v.recuperado && v.situacao.startsWith('atraso')) return `Recuperado em ${formatarData(v.recuperado.recuperado_em)}`;
  if (v.marco) return textoDoMarco(v.marco);
  if (v.plano) return `${v.plano.proximo.nome} em ${formatarData(v.plano.dataProximo)}`;
  if (v.situacao === 'sem_doacao') {
    const quando = v.doador.cadastrado_em ? `Cadastro em ${formatarData(v.doador.cadastrado_em)}` : 'Cadastro sem doação';
    return v.rel?.status_conversa ? `${quando} · conversa iniciada` : quando;
  }
  if (v.situacao === 'pontual') return v.valorAlto ? 'Valor alto: contato pessoal' : `${v.pontual?.convites ?? 0} convite(s)`;
  return '';
}

export default function Doadores() {
  const { carregando, membro, email } = useMembro();
  const [carteira, setCarteira] = useState<Carteira | null>(null);
  const [erro, setErro] = useState('');
  // Ficha aberta e a fileira de onde veio (nos checkpoints, a mensagem sugerida é a do marco).
  const [aberto, setAberto] = useState<{ id: string; origem?: string } | null>(null);
  const [busca, setBusca] = useState('');
  // Seleção de vários cards de uma fileira (para dispensar lembretes de uma vez).
  const [selecao, setSelecao] = useState<{ chave: string; ids: string[] } | null>(null);
  const [dispensando, setDispensando] = useState(false);

  const [avisoRetro, setAvisoRetro] = useState<string | null>(null);
  const recarregar = useCallback(() => carregarCarteira().then(setCarteira).catch((e: Error) => setErro(e.message)), []);
  const salvou = useCallback(async () => {
    await recarregar();
  }, [recarregar]);

  useEffect(() => {
    if (podeVer(membro, 'doadores')) recarregar();
  }, [membro, recarregar]);

  const fileiras = useMemo(() => (carteira ? montarFileiras(carteira) : []), [carteira]);
  const recuperacao = useMemo(() => (carteira ? resumoRecuperacao(carteira.visoes) : null), [carteira]);
  const encontrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!carteira || q.length < 2) return [];
    return carteira.visoes.filter((v) => [v.doador, ...v.vinculados].map((d) => `${d.nome ?? ''} ${d.email ?? ''}`).join(' ').toLowerCase().includes(q)).slice(0, 40);
  }, [busca, carteira]);

  if (carregando) return <Carregando />;
  if (!membro || !podeVer(membro, 'doadores')) return <SemAcesso email={email} />;

  const visaoAberta = carteira?.visoes.find((v) => v.doador.id === aberto?.id) ?? null;
  const desatualizado = !!carteira && carteira.visoes.length > 0 && (!carteira.dadosDe || diasEntre(carteira.dadosDe, carteira.hoje) > DIAS_PARA_CONFERIR);
  const contagem = (s: Situacao) => carteira?.visoes.filter((v) => v.situacao === s).length ?? 0;
  const atrasados = contagem('atraso_1') + contagem('atraso_2') + contagem('atraso_3');
  const mensal = carteira?.visoes.filter((v) => v.situacao === 'em_dia').reduce((s, v) => s + (v.valorMensal ?? v.principal?.valor ?? 0), 0) ?? 0;
  const virou = carteira?.visoes.filter((v) => v.virouMensal).length ?? 0;
  const atencao = fileiras.find((f) => f.chave === 'atencao')?.itens ?? [];
  const primeiro = atencao[0] ?? fileiras.find((f) => f.chave.startsWith('atraso') && f.itens.length)?.itens[0] ?? null;

  /** Botão da fileira que baixa os contatos dela num .vcf ("Nome - Etiqueta - dd/mm"). */
  const botaoContatos = (chave: string, itens: VisaoDoador[]) => {
    const c = carteira ? contatosDaFileira(chave, itens, carteira.hoje) : null;
    if (!c) return undefined;
    const baixar = () => {
      const url = URL.createObjectURL(new Blob([c.conteudo], { type: 'text/vcard;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = c.arquivo;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return (
      <button type="button" className="botao secundario pequeno" onClick={baixar} title="Arquivo de contatos para salvar no celular">
        {c.rotuloBotao} ({c.quantidade})
      </button>
    );
  };

  const alternar = (id: string) =>
    setSelecao((s) => s && { ...s, ids: s.ids.includes(id) ? s.ids.filter((x) => x !== id) : [...s.ids, id] });

  /** Botão "Selecionar" das fileiras com lembretes do plano. */
  const botaoSelecionar = (chave: string, itens: VisaoDoador[]) => {
    const comMarco = itens.filter((v) => v.marco);
    if (comMarco.length < 2) return null;
    if (selecao?.chave !== chave) {
      return <button type="button" className="botao secundario pequeno" onClick={() => setSelecao({ chave, ids: [] })}>Selecionar</button>;
    }
    const todos = selecao.ids.length === comMarco.length;
    return (
      <button type="button" className="botao secundario pequeno"
        onClick={() => setSelecao({ chave, ids: todos ? [] : comMarco.map((v) => v.doador.id) })}>
        {todos ? 'Limpar' : 'Selecionar todos'}
      </button>
    );
  };

  async function dispensarSelecionados() {
    if (!carteira || !selecao?.ids.length) return;
    const linhas = carteira.visoes
      .filter((v) => selecao.ids.includes(v.doador.id) && v.marco)
      .map((v) => ({ doador_id: v.doador.id, data_marco: v.marco!.data, checkpoint: v.marco!.checkpoint.chave }));
    setDispensando(true);
    const { error } = await supabase().from('marcos_dispensados').insert(linhas);
    setDispensando(false);
    if (error) return setErro(error.message);
    setSelecao(null);
    await recarregar();
  }

  const card = (v: VisaoDoador, chave?: string) => (
    <Card
      key={v.doador.id}
      titulo={v.doador.nome ?? 'Sem nome'}
      linha={detalhe(v, carteira?.hoje ?? '', chave) || undefined}
      grande={(v.valorMensal ?? v.principal?.valor) ? formatarReais((v.valorMensal ?? v.principal?.valor)!) : undefined}
      selo={NOME_SITUACAO[v.situacao]}
      cor={COR[v.situacao]}
      aoAbrir={() => (selecao && selecao.chave === chave && v.marco ? alternar(v.doador.id) : setAberto({ id: v.doador.id, origem: chave }))}
      marcado={selecao && selecao.chave === chave && v.marco ? selecao.ids.includes(v.doador.id) : undefined}
    />
  );

  const titulo = !carteira
    ? 'Carregando doadores…'
    : atencao.length
      ? `${atencao.length} ${atencao.length === 1 ? 'doador precisa' : 'doadores precisam'} de você hoje`
      : atrasados
        ? `${atrasados} ${atrasados === 1 ? 'doação' : 'doações'} em atraso`
        : 'Carteira em dia';

  return (
    <Tela membro={membro}>
      <Destaque
        rotulo="Carteira de doadores"
        titulo={titulo}
        cor={atencao.length || atrasados ? '#E5533D' : '#3FA66B'}
        meta={
          carteira
            ? [
                `${contagem('em_dia')} mensais em dia`,
                `${atrasados} em atraso`,
                `${contagem('pontual')} pontuais`,
                `${formatarReais(mensal)} por mês`,
                virou === 1 ? '1 pontual virou mensal' : `${virou} pontuais viraram mensais`,
                carteira.dadosDe ? `pagamentos de ${formatarData(carteira.dadosDe)}` : null,
              ]
            : []
        }
        acoes={
          primeiro ? (
            <button type="button" className="botao" onClick={() => setAberto({ id: primeiro.doador.id })}>
              ▶ Começar por {primeiro.doador.nome?.split(' ')[0] ?? 'o primeiro'}
            </button>
          ) : undefined
        }
      />

      <div className="miolo">
        <Ferramentas>
          <button type="button" className="link-botao" style={{ alignSelf: 'center' }} onClick={() => gerarPlanilha(exportarCarteira(carteira?.visoes ?? []))}>
            Baixar carteira completa (.xlsx)
          </button>
          <button type="button" className="link-botao" style={{ alignSelf: 'center' }}
            title="Todos os doadores com número, para importar no celular da Captação. Nome no formato: Nome - Doador recorrente - ATIVO (ou INADIMPLENTE / INATIVO)."
            onClick={() => {
              const { vcf } = contatosParaCelular(carteira?.visoes ?? [], carteira?.hoje ?? new Date().toISOString().slice(0, 10));
              const url = URL.createObjectURL(new Blob([vcf], { type: 'text/vcard;charset=utf-8' }));
              const a = document.createElement('a');
              a.href = url; a.download = `Contatos doadores CASD ${(carteira?.hoje ?? '').slice(0, 10)}.vcf`;
              document.body.appendChild(a); a.click(); a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 2000);
            }}>
            Contatos para o celular (.vcf)
          </button>
          <label className="link-botao" style={{ alignSelf: 'center', cursor: 'pointer' }}
            title="Escolha o relatório de fichas da Trackmob (.csv). Ele é lido só neste navegador e nada é guardado. Sai a planilha dos vídeos de retrospectiva: abas Mensais e Doação única.">
            {avisoRetro ?? 'Retrospectiva do ano (.xlsx)'}
            <input type="file" accept=".csv,text/csv" hidden onChange={async (e) => {
              const arquivo = e.target.files?.[0];
              e.target.value = '';
              if (!arquivo) return;
              const { fichas, faltando } = lerFichas(decodificar(await arquivo.arrayBuffer()));
              if (faltando.length) { setAvisoRetro(`Não é o relatório de fichas (falta: ${faltando.join(', ')})`); return; }
              setAvisoRetro(null);
              gerarPlanilha(exportarRetrospectiva(carteira?.visoes ?? [], Number((carteira?.hoje ?? '2026').slice(0, 4)), fichas));
            }} />
          </label>
          <label className="campo">
            <span className="sr">Buscar doador</span>
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou e-mail" />
          </label>
        </Ferramentas>

        {recuperacao && (
          <section className="pilha placar" aria-label="Recuperação de inadimplentes" style={{ gap: 8 }}>
            <h2 className="titulo-placar">Recuperação de inadimplentes</h2>
            <div className="numeros">
              <div className="numero positivo" title="Inadimplentes que voltaram a doar">
                <strong>{recuperacao.doadores}</strong><span>Recuperados</span>
              </div>
              <div className="numero positivo" title={`Pago por eles desde que ficaram inadimplentes (cobranças importadas da Trackmob)${recuperacao.aguardandoPagamento ? `; ${recuperacao.aguardandoPagamento} aguardando a próxima importação` : ''}`}>
                <strong>{formatarReais(recuperacao.recebido)}</strong><span>Recebido de volta{recuperacao.aguardandoPagamento ? ` · ${recuperacao.aguardandoPagamento} a confirmar` : ''}</span>
              </div>
              <div className="numero positivo" title="Soma das doações mensais dos recuperados">
                <strong>{formatarReais(recuperacao.porMes)}</strong>
                <span>Por mês{recuperacao.diferencaMensal ? ` · ${recuperacao.diferencaMensal > 0 ? '+' : '−'}${formatarReais(Math.abs(recuperacao.diferencaMensal))} vs. antes` : ''}</span>
              </div>
              <div className="numero negativo" title={`${formatarReais(recuperacao.porMesEmAtraso)} por mês em risco`}>
                <strong>{recuperacao.emAtraso}</strong><span>Em atraso · {formatarReais(recuperacao.porMesEmAtraso)}/mês{recuperacao.desistiram ? ` · ${recuperacao.desistiram} pararam` : ''}</span>
              </div>
            </div>
          </section>
        )}

        {erro && <p className="aviso erro">Erro ao carregar: {erro}</p>}
        {carteira && desatualizado && (
          <p className="aviso" role="note">
            Pagamentos de {carteira.dadosDe ? formatarData(carteira.dadosDe) : 'data desconhecida'}: importe os relatórios novos ou confira na Trackmob antes de cobrar.
          </p>
        )}

        {busca.trim().length >= 2 && (
          <Fileira titulo="Resultado da busca" quantidade={encontrados.length} vazio="Ninguém encontrado.">
            {encontrados.map((v) => card(v))}
          </Fileira>
        )}

        {carteira && carteira.visoes.length === 0 && (
          <p className="aviso">Nenhum doador ainda. Importe os relatórios em Início › Importar.</p>
        )}

        {fileiras.filter((f) => f.itens.length > 0).map((f) => (
          <Fileira key={f.chave} titulo={f.titulo} cor={COR_FILEIRA[f.chave]} quantidade={f.itens.length}
            acao={<>{botaoSelecionar(f.chave, f.itens)}{botaoContatos(f.chave, f.itens)}</>}>
            {f.itens.map((v) => card(v, f.chave))}
          </Fileira>
        ))}
      </div>

      {selecao && (
        <div className="barra-selecao" role="region" aria-label="Seleção">
          <span>{selecao.ids.length} {selecao.ids.length === 1 ? 'selecionado' : 'selecionados'}</span>
          <button type="button" className="botao" disabled={!selecao.ids.length || dispensando} onClick={dispensarSelecionados}
            title="Tira os lembretes do plano sem registrar contato">
            {dispensando ? 'Dispensando…' : 'Dispensar lembretes'}
          </button>
          <button type="button" className="botao secundario" onClick={() => setSelecao(null)}>Cancelar</button>
        </div>
      )}

      {visaoAberta && carteira && (
        <FichaDoador
          key={visaoAberta.doador.id}
          visao={visaoAberta}
          modelos={carteira.modelos}
          dadosDe={carteira.dadosDe}
          hoje={carteira.hoje}
          nomeMembro={membro.nome}
          origem={aberto?.origem}
          aoFechar={() => setAberto(null)}
          aoSalvar={salvou}
        />
      )}
    </Tela>
  );
}
