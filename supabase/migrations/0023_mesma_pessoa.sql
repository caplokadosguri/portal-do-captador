-- A mesma pessoa às vezes tem dois cadastros na Trackmob (ex.: doação antiga no cartão com outro nome
-- e uma nova por Pix). O membro confere e vincula na ficha: o cadastro secundário passa a ser lido
-- junto com o principal (doações, cobranças, contatos) e o plano conta da doação mais antiga.
create table mesma_pessoa (
  doador_id     text primary key references doadores (id) on delete cascade,
  principal_id  text not null references doadores (id) on delete cascade,
  vinculado_por text not null default privado.meu_email(),
  vinculado_em  timestamptz not null default now(),
  check (doador_id <> principal_id)
);
create index on mesma_pessoa (principal_id);
alter table mesma_pessoa enable row level security;
create policy mesma_pessoa_ver on mesma_pessoa for select using (privado.posso('doadores'));
create policy mesma_pessoa_criar on mesma_pessoa for insert with check (privado.posso('doadores'));
create policy mesma_pessoa_mudar on mesma_pessoa for update using (privado.posso('doadores')) with check (privado.posso('doadores'));
create policy mesma_pessoa_apagar on mesma_pessoa for delete using (privado.posso('doadores'));
