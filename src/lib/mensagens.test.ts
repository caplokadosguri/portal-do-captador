import { describe, expect, it } from 'vitest';
import { completarVariacoes, partesDaVariacao, saudacaoDaHora, Variacoes, versaoSugerida } from './mensagens';

const v: Variacoes = {
  1: { m: [{ rotulo: 'A', texto: 'Olá, doador' }], f: [{ rotulo: 'A', texto: 'Olá, doadora' }] },
  2: { m: [{ rotulo: 'A', texto: 'Versão 2' }], f: [{ rotulo: 'A', texto: '' }] },
  3: { m: [{ rotulo: 'A', texto: '' }], f: [{ rotulo: 'A', texto: '' }] },
};

describe('versões das mensagens', () => {
  it('escolhe o tratamento e cai no outro se estiver vazio', () => {
    expect(partesDaVariacao(v, 1, 'f')![0].texto).toBe('Olá, doadora');
    expect(partesDaVariacao(v, 2, 'f')![0].texto).toBe('Versão 2');
    expect(partesDaVariacao(v, 3, 'm')).toBeNull();
  });

  it('versão sugerida pela quantidade de mensagens do plano, pulando versões vazias', () => {
    expect(versaoSugerida(v, 0)).toBe(1);
    expect(versaoSugerida(v, 1)).toBe(2);
    expect(versaoSugerida(v, 2)).toBe(2); // a 3 está em branco
    expect(versaoSugerida(v, 3)).toBe(1);
    expect(versaoSugerida(null, 1)).toBe(1);
  });

  it('completa as variações para o editor', () => {
    const c = completarVariacoes(null, [{ rotulo: 'A', texto: 'base' }]);
    expect(c['1'].f[0].texto).toBe('base');
    expect(c['3'].m).toEqual([{ rotulo: 'A', texto: '' }]);
  });

  it('saudação pela hora', () => {
    expect(saudacaoDaHora(9)).toBe('Bom dia');
    expect(saudacaoDaHora(14)).toBe('Boa tarde');
    expect(saudacaoDaHora(20)).toBe('Boa noite');
  });
});

describe('versão iteano e tempo com possessivo', () => {
  it('iteano usa a versão 4 se estiver preenchida', async () => {
    const { versaoSugerida: sug } = await import('./mensagens');
    const comIteano = { ...v, 4: { m: [{ rotulo: 'A', texto: 'Saudações Iteanas, {apelido}' }], f: [] } };
    expect(sug(comIteano, 1, true)).toBe(4);
    expect(sug(v, 1, true)).toBe(2);
  });

  it('seu/seus antes do tempo e apelido na saudação', async () => {
    const { comPossessivo, preencherModelo } = await import('./contato');
    expect(comPossessivo('1 ano e meio')).toBe('seu 1 ano e meio');
    expect(comPossessivo('2 anos')).toBe('seus 2 anos');
    expect(comPossessivo('6 meses')).toBe('seus 6 meses');
    expect(preencherModelo('Saudações Iteanas, {apelido}! {seu_tempo}', { nome: 'Ana Teste', tempo: '2 anos e meio', apelido: 'Tampinha' }))
      .toBe('Saudações Iteanas, Tampinha! seus 2 anos e meio');
    expect(preencherModelo('{apelido}', { nome: 'Ana Teste' })).toBe('Ana');
  });
});

describe('tratamento só quando o texto muda', () => {
  it('pede tratamento só se masculino e feminino diferem', async () => {
    const { mudaComTratamento } = await import('./mensagens');
    expect(mudaComTratamento(v, 1)).toBe(true);
    expect(mudaComTratamento({ 1: { m: [{ rotulo: 'A', texto: 'igual' }], f: [{ rotulo: 'A', texto: 'igual' }] } }, 1)).toBe(false);
    expect(mudaComTratamento(v, 2)).toBe(false); // feminino vazio
  });
});

describe('cobrança pelo meio de pagamento', () => {
  it('escolhe Pix, boleto ou cartão', async () => {
    const { modeloDeCobranca, motivoDoModelo } = await import('./contato');
    expect(modeloDeCobranca('Pix')).toBe('cobranca_pix');
    expect(modeloDeCobranca('Boleto')).toBe('cobranca_boleto');
    expect(modeloDeCobranca('Cartão de crédito')).toBe('cobranca');
    expect(modeloDeCobranca(null)).toBe('cobranca');
    expect(motivoDoModelo('cobranca_pix')).toBe('cobranca');
  });
});

describe('celular e telefone', () => {
  it('lê os dois campos da Trackmob, com títulos variados', async () => {
    const { lerRelatorio } = await import('./relatorios');
    const csv = 'ID do doador,Nome,Celular,Telefone fixo,Receber WhatsApp\nA1,Ana Teste,,(12) 99999-0001,Sim\nA2,Beto Teste,(12) 99999-0002,(12) 99999-0002,Sim\n';
    const r = lerRelatorio('doadores', csv);
    expect(r.linhas.map((l) => [l.celular, l.telefone])).toEqual([[null, '(12) 99999-0001'], ['(12) 99999-0002', '(12) 99999-0002']]);
  });

  it('mostra um número só quando os dois batem e escolhe o celular para o WhatsApp', async () => {
    const { numerosDoDoador, numeroParaWhatsApp } = await import('./contato');
    expect(numerosDoDoador({ celular: '(12) 99999-0002', telefone: '5512999990002' })).toHaveLength(1);
    expect(numerosDoDoador({ celular: null, telefone: '(12) 99999-0001' }).map((n) => n.rotulo)).toEqual(['Telefone']);
    expect(numeroParaWhatsApp({ celular: '(12) 3333-4444', telefone: '(12) 99999-0001' })).toBe('(12) 99999-0001');
    expect(numeroParaWhatsApp({ celular: null, telefone: null })).toBeNull();
  });
});

describe('números no relatório de cobranças', () => {
  it('pega Celular e Tel. residencial das cobranças', async () => {
    const { lerRelatorio } = await import('./relatorios');
    const csv = 'ID da cobrança;ID da doação;ID do doador;Data de vencimento;Status da cobrança;Nome do doador;Celular;Tel. residencial\nC1;D1;P1;05/11/2026;Pago;Ana Teste;(12) 99999-0001;\n';
    const r = lerRelatorio('cobrancas', csv);
    expect(r.apoio!.doadores[0]).toMatchObject({ id: 'P1', celular: '(12) 99999-0001', telefone: null });
  });
});
