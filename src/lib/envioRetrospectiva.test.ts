import { describe, expect, it } from 'vitest';
import { apresentacao, listaDeEnvio, mensagemFinal, textoDoVideo } from './envioRetrospectiva';

// Dados inventados.
const cob = (id: string) => Array.from({ length: 12 }, (_, i) => { const m = String(i + 1).padStart(2, '0'); return { id: `C${id}${m}`, doacao_id: `D${id}`, vencimento: `2026-${m}-05`, pago_em: `2026-${m}-06`, competencia: `${m}/2026`, valor: 30 }; });
const visao = (id: string, nome: string, celular: string) => ({
  doador: { id: `${id}0000000-x`, nome, email: `${id}@exemplo.com`, celular, aceita_whatsapp: true }, vinculados: [], inicio: '2024-01-01', plano: { mesesDeDoacao: 36 },
  valorMensal: 30, recuperado: null, rel: null, situacao: 'em_dia', doacoes: [{ id: `D${id}`, criada_em: '2024-01-01', frequencia: 'Mensal', status: 'Ativa', campanha: 'Doe', valor: 30 }], cobrancas: cob(id),
}) as never;

describe('lista de envio', () => {
  it('nome completo, número, link e mensagem; divide em 2 dias na ordem dos vídeos', () => {
    const vs = ['a', 'b', 'c', 'd', 'e', 'f'].map((x, i) => visao(x, `Pessoa${'ABCDEF'[i]} Exemplo`, `12 99999-000${i}`));
    const l = listaDeEnvio(vs, 2026, []);
    expect(l.map((x) => x.dia)).toEqual([1, 1, 1, 2, 2, 2]);
    expect(l[0]).toMatchObject({ nome: 'PessoaA Exemplo', tipo: 'Mensal', situacao: 'em dia', whatsapp: '(12) 99999-0000', aceitaWhatsapp: 'sim', link: 'https://wa.me/5512999990000' });
    expect(l[0].mensagem1).toContain('Boa tarde, Pessoaa, tudo bem?');
    expect(l[0].mensagem4).toBe('Em nome de todo o CASD, agradecemos seu apoio e esperamos continuar contando com você em 2027.');
    expect(l[0].mensagem2 + l[0].mensagem3).not.toContain('\n');
  });
  it('mensagens por público', () => {
    expect(apresentacao('', 'Bom dia')).toBe('Bom dia, tudo bem? Aqui quem fala é o Rafael, diretor de captação do CASD, esse é o nosso novo número de contato.');
    expect(textoDoVideo('f')[1]).toContain('como doadora e');
    expect(textoDoVideo('')[1]).toContain('como doador(a) e');
  });
  it('gênero pelo nome quando o cadastro não diz', async () => {
    const { generoPeloNome } = await import('./envioRetrospectiva');
    expect(['Ana', 'Beatriz', 'Isabel', 'Aline', 'Raquel', 'Gisele', 'Thaís', 'Yasmin'].map(generoPeloNome)).toEqual(Array(8).fill('f'));
    expect(['João', 'Rafael', 'Lucas', 'Luiz', 'José', 'André', 'Vinícius', 'Wellington', 'Henrique', 'Davi', 'Arthur', 'Luca'].map(generoPeloNome)).toEqual(Array(12).fill('m'));
    expect(generoPeloNome('')).toBe('');
    expect(mensagemFinal('parou')).toBe('Em nome de todo o CASD, agradecemos seu apoio e esperamos poder voltar a contar com você em 2027.');
    expect(mensagemFinal('')).toBe('Em nome de todo o CASD, agradecemos seu apoio e esperamos poder contar com você em 2027.');
  });
});
