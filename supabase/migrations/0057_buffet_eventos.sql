-- Buffet EL — etapa 2: eventos realizados com entradas, saídas, staff e menu.
--
-- Continua separado dos espaços: nada aqui toca receitas/contas_pagar, e o
-- dinheiro do buffet nunca entra no fechamento de nenhum espaço. Enquanto o
-- buffet não tem conta própria, cada lançamento guarda em "conta" onde o
-- dinheiro caiu ou saiu (ex.: "Nubank Usine"), para o acerto entre as empresas.

create table if not exists public.buffet_eventos (
  id uuid primary key default gen_random_uuid(),
  numero integer generated always as identity unique,
  status text not null default 'confirmado' check (status in ('confirmado', 'realizado', 'cancelado')),
  cliente_nome text not null,
  nome_evento text,
  tipo_evento text,
  data_evento date not null,
  local text,
  convidados integer,
  valor_contratado numeric(12, 2),
  orcamento_id uuid references public.buffet_orcamentos(id) on delete set null,
  -- Menu servido (itens dos cadastros) + detalhe livre do que foi servido.
  comidas text[] not null default '{}',
  bebidas text[] not null default '{}',
  extras text[] not null default '{}',
  cardapio_detalhe text,
  observacoes text,
  created_by uuid default auth.uid(),
  created_by_nome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.buffet_lancamentos (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.buffet_eventos(id) on delete restrict,
  tipo text not null check (tipo in ('entrada', 'saida')),
  categoria text not null,
  data date not null,
  pessoa text,
  descricao text not null,
  valor numeric(12, 2) not null check (valor > 0),
  status text not null default 'pago' check (status in ('pago', 'pendente')),
  conta text,
  -- De onde veio, quando o lançamento foi transferido de um espaço
  -- (ex.: 'contas_pagar:<id>' do Usine) — rastro para auditoria.
  origem text,
  observacoes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists buffet_lancamentos_evento_idx on public.buffet_lancamentos (evento_id);

create table if not exists public.buffet_staff (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.buffet_eventos(id) on delete restrict,
  nome text not null,
  funcao text,
  valor numeric(12, 2) not null default 0 check (valor >= 0),
  pago boolean not null default false,
  data_pagamento date,
  conta text,
  origem text,
  observacoes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists buffet_staff_evento_idx on public.buffet_staff (evento_id);

-- Acesso: o mesmo dos orçamentos (admin, financeiro, operacional); excluir só admin.
do $$
declare t text;
begin
  foreach t in array array['buffet_eventos', 'buffet_lancamentos', 'buffet_staff'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s_select" on public.%1$I', t);
    execute format('create policy "%1$s_select" on public.%1$I for select to authenticated using (public.get_my_role() in (''admin'',''financeiro'',''operacional''))', t);
    execute format('drop policy if exists "%1$s_insert" on public.%1$I', t);
    execute format('create policy "%1$s_insert" on public.%1$I for insert to authenticated with check (public.get_my_role() in (''admin'',''financeiro'',''operacional''))', t);
    execute format('drop policy if exists "%1$s_update" on public.%1$I', t);
    execute format('create policy "%1$s_update" on public.%1$I for update to authenticated using (public.get_my_role() in (''admin'',''financeiro'',''operacional'')) with check (public.get_my_role() in (''admin'',''financeiro'',''operacional''))', t);
    execute format('drop policy if exists "%1$s_delete" on public.%1$I', t);
    execute format('create policy "%1$s_delete" on public.%1$I for delete to authenticated using (public.get_my_role() = ''admin'')', t);
    execute format('drop policy if exists "%1$s_sem_credenciamento" on public.%1$I', t);
    execute format('create policy "%1$s_sem_credenciamento" on public.%1$I as restrictive for all to authenticated using (public.get_my_role() <> ''credenciamento'') with check (public.get_my_role() <> ''credenciamento'')', t);
  end loop;
end $$;
