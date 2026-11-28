-- A Trackmob tem dois campos de número: "Celular" e "Telefone". Antes só o Celular era lido,
-- e quem preencheu só o outro ficava "não informado". Agora os dois ficam guardados.
alter table doadores add column if not exists telefone text;

-- Uma importação com o campo em branco não apaga um número já conhecido
-- (os relatórios de doações, cobranças e doadores trazem os números de formas diferentes).
create or replace function privado.manter_numeros() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.celular := coalesce(nullif(trim(new.celular), ''), old.celular);
  new.telefone := coalesce(nullif(trim(new.telefone), ''), old.telefone);
  return new;
end;
$$;
drop trigger if exists manter_numeros on doadores;
create trigger manter_numeros before update on doadores
  for each row execute function privado.manter_numeros();
