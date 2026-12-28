import { describe, expect, it } from 'vitest';
import { linhasPontuais, linhasRetrospectiva, primeiroNome, textoDoTempo } from './retrospectiva';
import type { Ficha } from './fichas';
import type { VisaoDoador } from './carteira';

const visao = (id: string, nome: string, inicio: string, meses: number, valor: number, extra: Partial<VisaoDoador> = {}) => ({
  doador: { id: `${id}0000000-x`, nome },
  inicio,
  plano: { mesesDeDoacao: meses },
  valorMensal: valor,
  recuperado: null,
  rel: null,
  doacoes: [{ id: `D${id}`, criada_em: inicio, campanha: null }],
  cobrancas: Array.from({ length: 12 }, (_, i) => ({ id: `C${id}${i}`, doacao_id: `D${id}`, vencimento: `2026-${String(i + 1).padStart(2, '0')}-05`, pago_em: inicio <= `2026-${String(i + 1).padStart(2, '0')}-05` ? `2026-${String(i + 1).padStart(2, '0')}-05` : null, competencia: `${String(i + 1).padStart(2, '0')}/2026` })),
  ...extra,
}) as unknown as VisaoDoador;

describe('retrospectiva', () => {
  it('textos', () => {
    expect(textoDoTempo(43)).toBe('3 anos e 7 meses');
    expect(textoDoTempo(12)).toBe('1 ano');
    expect(textoDoTempo(5)).toBe('5 meses');
    expect(primeiroNome('MARIA da silva')).toBe('Maria');
  });

  it('selos por prioridade, no máximo dois', () => {
    const vs = [
      visao('a', 'Ana Teste', '2019-05-01', 91, 20, { doacoes: [{ id: 'Da', criada_em: '2019-05-01', campanha: 'Jogo dos Amigos 2019', valor: 20 }], doador: { id: 'a0000000-x', nome: 'Ana Teste', celular: '(61) 99999-0000' } } as never),
      ...Array.from({ length: 9 }, (_, i) => visao(String(i + 1), `Pessoa${i}`, `2024-0${(i % 8) + 1}-10`, 30, 30)),
      visao('z', 'Zeca Teste', '2026-11-03', 1, 300),
    ];
    const l = linhasRetrospectiva(vs, 2026);
    const ana = l.find((x) => x.primeiroNome === 'Ana')!;
    expect(ana).toMatchObject({ mensalDesde: 'maio de 2019', anoInicio: 2019, tempo: '7 anos e 7 meses', campanha: 'Jogo dos Amigos 2019', ddd: 61 });
    expect(ana.mesesComDoacao).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(ana.selos).toEqual([
      { tipo: 'ranking', pct: 10, texto: 'Entre os 10% doadores mais antigos do CASD' },
      { tipo: 'estado_raro', pct: 1, texto: 'A única pessoa que doou do Distrito Federal' },
    ]);
    const zeca = l.find((x) => x.primeiroNome === 'Zeca')!;
    expect(zeca.selos.map((s) => s.tipo)).toEqual(['ranking', 'reta_final']);
    expect(zeca.mesesComDoacao).toEqual([11, 12]);
    expect(ana.arquivo).toBe('Ana_a0000000.mp4');
    expect(JSON.stringify(l)).not.toMatch(/@|\d{4,}-\d{4}/);
  });

  it('doação única vem das fichas, sem quem já é mensal', () => {
    const f = (email: string, campanha: string, valor: number, data: string, extra: Partial<Ficha> = {}): Ficha =>
      ({ email, nome: 'Carla Teste', telefone: '', primeiroNome: 'Carla', tratamento: 'f', ddd: 92, campanha, valor, frequencia: 'unica', pago: true, criadaEm: data, membro: '', ...extra });
    const vs = [visao('a', 'Ana Teste', '2019-05-01', 91, 20, { doador: { id: 'a0000000-x', nome: 'Ana', email: 'ana@exemplo.com' } } as never)];
    const fichas = [
      f('carla@exemplo.com', 'Jogo dos Amigos 2026', 100, '2026-05-10', { membro: 'Pedro Souza' }),
      f('carla@exemplo.com', 'Jogo dos Amigos 2026', 50, '2026-06-01'),
      f('davi@exemplo.com', 'Doe 2026', 30, '2026-10-02', { primeiroNome: 'Davi', tratamento: 'm', ddd: 12 }),
      f('ana@exemplo.com', 'Doe 2026', 30, '2026-03-02'),
      f('eva@exemplo.com', 'Jogo dos Amigos 2026', 20, '2026-05-02', { pago: false }),
      f('ivo@exemplo.com', 'Jogo dos Amigos 2025', 20, '2025-05-02'),
    ];
    const l = linhasPontuais(fichas, vs, 2026);
    expect(l.map((x) => x.primeiroNome)).toEqual(['Carla', 'Davi']);
    expect(l[0]).toMatchObject({ total: 150, campanha: 'Jogo dos Amigos 2026', membro: 'Pedro Souza', mesesComDoacao: [5, 6], foraDeCampanha: false, doadoresCampanha: 1 });
    expect(l[1]).toMatchObject({ foraDeCampanha: true, ddd: 12, maisLonge: false });
    expect(l[1].selos.map((s) => s.tipo)).toContain('reta_final');
    expect(l[0].codigo).toMatch(/^u[0-9a-z]{7}$/);
  });
});

describe('campanha de ano anterior', () => {
  it('tira o ano quando a página é de antes do início', () => {
    const v = visao('g', 'Gil Teste', '2025-05-16', 19, 50, { doacoes: [{ id: 'Dg', criada_em: '2025-05-16', campanha: 'Jogo dos Amigos 2022 - Doadores', valor: 50 }] } as never);
    const w = visao('h', 'Hugo Teste', '2022-05-16', 55, 50, { doacoes: [{ id: 'Dh', criada_em: '2022-05-16', campanha: 'Jogo dos Amigos 2022 - Doadores', valor: 50 }] } as never);
    const l = linhasRetrospectiva([v, w], 2026);
    expect(l.find((x) => x.primeiroNome === 'Gil')?.campanha).toBe('Jogo dos Amigos');
    expect(l.find((x) => x.primeiroNome === 'Hugo')?.campanha).toBe('Jogo dos Amigos 2022');
  });
});

describe('nome público da campanha', () => {
  it('só Jogo dos Amigos e Adote um Aluno aparecem', async () => {
    const { nomePublicoDaCampanha } = await import('./retrospectiva');
    expect(nomePublicoDaCampanha('Jogo dos Amigos 2022 - Doadores')).toBe('Jogo dos Amigos 2022');
    expect(nomePublicoDaCampanha('Doadores Jogo dos Amigos')).toBe('Jogo dos Amigos');
    expect(nomePublicoDaCampanha('Doadores Adote um aluno FUVEST')).toBe('Adote um Aluno');
    expect(nomePublicoDaCampanha('Adote um Aluno 2026')).toBe('Adote um Aluno 2026');
    for (const c of ['Ex-iteanos (Grupos de turma) - Doadores', 'Inicial - Iteanos', 'Coronavirus - Doadores', 'Inscritos Corrida', 'Doe 2026', 'Página Inicial - Boas vindas doadores'])
      expect(nomePublicoDaCampanha(c)).toBe('');
  });
});

describe('fichas', () => {
  it('lê só os campos da retrospectiva', async () => {
    const { lerFichas, nomeCurto } = await import('./fichas');
    expect(nomeCurto('PEDRO henrique da silva')).toBe('Pedro Silva');
    const csv = [
      'Nome;Primerio Nome;Email;Número de Telefone;Sexo;Campanha;Número do Cartão;Valor;Frequência;Status do Pagamento;Criado em;;',
      'Carla Teste;carla;Carla@Exemplo.com;(92) 99999-0000;Feminino;Jogo dos Amigos 2026;4111111111111111;100.0;Única;Pago;2026-05-10 10:00:00 -0300;"Turma_ITA: ; Membros_do_Jogo_dos_Amigos_Novo: PEDRO henrique souza";',
    ].join('\n');
    const { fichas, faltando } = lerFichas(csv);
    expect(faltando).toEqual([]);
    expect(fichas).toEqual([{ email: 'carla@exemplo.com', nome: 'Carla Teste', telefone: '(92) 99999-0000', primeiroNome: 'Carla', tratamento: 'f', ddd: 92, campanha: 'Jogo dos Amigos 2026', valor: 100, frequencia: 'unica', pago: true, criadaEm: '2026-05-10', membro: 'Pedro Souza' }]);
    expect(JSON.stringify(fichas)).not.toContain('4111');
  });
});

describe('quem parou ou está em atraso', () => {
  // Dados inventados.
  const cob = (id: string, meses: number[]) => meses.map((m) => ({ id: `C${id}${m}`, doacao_id: `D${id}`, vencimento: `2026-${String(m).padStart(2, '0')}-05`, pago_em: `2026-${String(m).padStart(2, '0')}-06`, competencia: `${String(m).padStart(2, '0')}/2026`, valor: 40 }));
  const parada = (id: string, nome: string, meses: number[]) => ({
    doador: { id: `${id}0000000-x`, nome, email: `${id}@exemplo.com`, celular: '(61) 99999-0000' }, inicio: null, plano: null, valorMensal: null, recuperado: null, rel: null, situacao: 'cancelada',
    doacoes: [{ id: `D${id}`, criada_em: '2026-03-01', frequencia: 'Mensal', status: 'Inativa', campanha: 'Jogo dos Amigos 2026', valor: 40 }],
    cobrancas: cob(id, meses),
  }) as unknown as VisaoDoador;
  it('2 meses ou mais vira mensal "parou"; 1 mês vira doação única "parou"', () => {
    const vs = [parada('p', 'Pedro Parou', [3, 4, 5]), parada('q', 'Quel Um Mes', [6]), visao('a', 'Ana Atraso', '2024-01-01', 30, 40, { situacao: 'atraso_1' } as never)];
    const m = linhasRetrospectiva(vs, 2026);
    expect(m.find((x) => x.primeiroNome === 'Pedro')).toMatchObject({ situacao: 'parou', mesesComDoacao: [3, 4, 5], total: 120, tempo: '' });
    // Em atraso, mas pagou novembro/dezembro: termina "em dia".
    expect(m.find((x) => x.primeiroNome === 'Ana')?.situacao).toBe('em dia');
    const semFim = visao('b', 'Bia Atraso', '2024-01-01', 30, 40, { situacao: 'atraso_2' } as never);
    semFim.cobrancas = semFim.cobrancas.filter((c) => (c.vencimento ?? '') < '2026-10-01');
    expect(linhasRetrospectiva([semFim], 2026)[0].situacao).toBe('inadimplente');
    expect(m.some((x) => x.primeiroNome === 'Quel')).toBe(false);
    const u = linhasPontuais([], vs, 2026);
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ primeiroNome: 'Quel', situacao: 'parou', total: 40, mesesComDoacao: [6], campanha: 'Jogo dos Amigos 2026' });
  });
});

describe('correções das prévias', () => {
  // Dados inventados.
  const semMeses = (v: VisaoDoador, faltam: number[]) => ({ ...v, cobrancas: v.cobrancas.map((c) => (faltam.includes(Number(c.competencia!.slice(0, 2))) ? { ...c, pago_em: null } : c)) }) as VisaoDoador;
  it('"voltou" só com 2+ meses sem pagar e para quem já doava antes do ano', () => {
    const rec = (m: string) => ({ recuperado: { recuperado_em: `2026-${m}-10`, status: 'recuperado' } } as never);
    const umMes = semMeses(visao('a', 'Alberto Um', '2024-01-01', 30, 30, rec('11')), [10]);
    const pausa = semMeses(visao('b', 'Bia Pausa', '2024-01-01', 30, 30, rec('08')), [5, 6, 7]);
    const novo = semMeses(visao('c', 'Caio Novo', '2026-01-10', 11, 30, rec('08')), [5, 6, 7]);
    const l = linhasRetrospectiva([umMes, pausa, novo], 2026);
    const tipos = (n: string) => l.find((x) => x.primeiroNome === n)!.selos.map((s) => s.tipo);
    expect(tipos('Alberto')).not.toContain('voltou');
    expect(tipos('Bia')).toContain('voltou');
    expect(tipos('Caio')).not.toContain('voltou');
    expect(tipos('Caio')).toContain('primeiro_ano');
  });
  it('doação única do mensal soma no total e no calendário; campanha posterior ao início sai', () => {
    const v = semMeses(visao('e', 'Edu Extra', '2023-06-01', 40, 30, { doador: { id: 'e0000000-x', nome: 'Edu Extra', email: 'edu@exemplo.com' },
      doacoes: [{ id: 'De', criada_em: '2026-10-01', campanha: 'Doadores - Adote um Aluno 2026', valor: 30 }] } as never), [5]);
    const unica = { email: 'edu@exemplo.com', nome: 'Edu Extra', telefone: '', primeiroNome: 'Edu', tratamento: '' as const, ddd: 12, campanha: 'Jogo dos Amigos 2026', valor: 60, frequencia: 'unica' as const, pago: true, criadaEm: '2026-05-10', membro: '' };
    const l = linhasRetrospectiva([v], 2026, [unica])[0];
    expect(l.mesesComDoacao).toContain(5);
    expect(l.campanha).toBe('');
    expect(linhasPontuais([unica], [v], 2026)).toHaveLength(0);
  });
  it('dezembro em aberto conta para quem está em dia', () => {
    const v = semMeses(visao('d', 'Dora Dez', '2024-01-01', 30, 30, { situacao: 'em_dia' } as never), [12]);
    const l = linhasRetrospectiva([v], 2026)[0];
    expect(l.mesesComDoacao).toContain(12);
  });
});

describe('membro é o próprio doador', () => {
  it('mesmo primeiro nome e sobrenome do membro no nome do doador', async () => {
    const { membroEhOProprio } = await import('./retrospectiva');
    expect(membroEhOProprio('Marcos Teixeira', 'Marcos de Lima Teixeira')).toBe(true);
    expect(membroEhOProprio('Ana Souza', 'ANA PAULA SOUZA')).toBe(true);
    expect(membroEhOProprio('Ana Lima', 'Ana Souza')).toBe(false);
    expect(membroEhOProprio('Pedro Souza', 'Ana Souza')).toBe(false);
  });
});

describe('correções da revisão do lote', () => {
  it('risada, "Pais" e cidade no lugar do nome: o vídeo abre sem nome', async () => {
    const { primeiroNome } = await import('./retrospectiva');
    expect(primeiroNome('Hahahahaha')).toBe('');
    expect(primeiroNome('kkkkk')).toBe('');
    expect(primeiroNome('Pais de Fulano')).toBe('');
    expect(primeiroNome('Petrolina Teste')).toBe('');
    expect(primeiroNome('HANNA souza')).toBe('Hanna');
    expect(primeiroNome('Kaká')).toBe('Kaká');
  });
  it('"Outro" na lista de membros não vira "Convite de Outro"', async () => {
    const { lerFichas } = await import('./fichas');
    const cab = 'Nome;Primerio Nome;Email;Número de Telefone;Sexo;Campanha;Cartão;Valor;Frequência;Status do Pagamento;Criado em;';
    const linha = 'Carla Teste;carla;carla@exemplo.com;(92) 99999-0000;Feminino;Jogo dos Amigos 2026;x;100.0;Única;Pago;2026-05-10 10:00:00 -0300;"Membros_do_Jogo_dos_Amigos_Novo: Outro; Membros_do_Jogo_dos_Amigos_Novo_other: qualquer";';
    expect(lerFichas(`${cab}\n${linha}`).fichas[0].membro).toBe('');
  });
});
