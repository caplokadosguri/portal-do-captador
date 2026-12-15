-- Mensagem da 1ª renovação (1 mês) no texto do Rafael (15/12/2026): "Essa semana" no lugar de "Hoje"
-- e a frase "Que seja o primeiro mês de muitos outros...". Muda a parte 2 (Agradecimento) das versões 1 e Iteano.
do $$
declare
  m text := 'Essa semana nós tivemos a alegria de comemorar seu primeiro mês como doador do curso! Que seja o primeiro mês de muitos outros com você nesse propósito de mudar o mundo por meio da educação. Sem pessoas como você, não conseguiríamos transformar as mais de 900 vidas que nós atendemos. Muito obrigado por acreditar em nosso trabalho e fazer parte da família CASD!';
  f text := replace(m, 'como doador do curso', 'como doadora do curso');
begin
  update public.modelos_mensagem set
    partes = jsonb_set(partes, '{1,texto}', to_jsonb(m)),
    variacoes = jsonb_set(jsonb_set(jsonb_set(jsonb_set(variacoes,
      '{1,m,1,texto}', to_jsonb(m)), '{1,f,1,texto}', to_jsonb(f)),
      '{4,m,1,texto}', to_jsonb(m)), '{4,f,1,texto}', to_jsonb(f))
  where chave = 'renovacao_1';
end $$;
