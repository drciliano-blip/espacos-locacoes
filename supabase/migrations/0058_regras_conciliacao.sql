-- Regras da casa para a conciliação do extrato pelo Assistente de IA (09/12/2026).
--
-- Cada regra diz o que fazer com uma linha do extrato cujo texto contém
-- `padrao_texto` (sem acento, minúsculo). Ex.: "aplicacao rdb" é dinheiro da
-- própria empresa (transferência), "gcr locacao" é retirada do sócio Zig.
-- O assistente só LÊ as regras para conferir o extrato; criar regra nova passa
-- por um cartão que a pessoa confirma.
--
-- espaco_id nulo = vale para todos os espaços.

create table if not exists public.regras_conciliacao (
  id uuid primary key default gen_random_uuid(),
  padrao_texto text not null check (length(trim(padrao_texto)) >= 3),
  tipo text not null default 'qualquer' check (tipo in ('entrada', 'saida', 'qualquer')),
  espaco_id uuid references public.espacos(id) on delete cascade,
  acao text not null check (acao in ('transferencia', 'ignorar', 'retirada_socio', 'despesa', 'receita', 'perguntar')),
  socio text,
  categoria_conta text,
  subcategoria_conta text,
  tipo_entrada text,
  explicacao text not null,
  ativo boolean not null default true,
  vezes_usado integer not null default 0,
  created_by uuid default auth.uid(),
  created_by_nome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists regras_conciliacao_espaco_idx on public.regras_conciliacao (espaco_id) where ativo;

alter table public.regras_conciliacao enable row level security;

drop policy if exists "regras_conciliacao_select" on public.regras_conciliacao;
create policy "regras_conciliacao_select" on public.regras_conciliacao for select to authenticated
  using (public.get_my_role() in ('admin', 'financeiro'));
drop policy if exists "regras_conciliacao_insert" on public.regras_conciliacao;
create policy "regras_conciliacao_insert" on public.regras_conciliacao for insert to authenticated
  with check (public.get_my_role() in ('admin', 'financeiro'));
drop policy if exists "regras_conciliacao_update" on public.regras_conciliacao;
create policy "regras_conciliacao_update" on public.regras_conciliacao for update to authenticated
  using (public.get_my_role() in ('admin', 'financeiro')) with check (public.get_my_role() in ('admin', 'financeiro'));
drop policy if exists "regras_conciliacao_delete" on public.regras_conciliacao;
create policy "regras_conciliacao_delete" on public.regras_conciliacao for delete to authenticated
  using (public.get_my_role() = 'admin');
drop policy if exists "regras_conciliacao_sem_credenciamento" on public.regras_conciliacao;
create policy "regras_conciliacao_sem_credenciamento" on public.regras_conciliacao as restrictive for all to authenticated
  using (public.get_my_role() <> 'credenciamento') with check (public.get_my_role() <> 'credenciamento');

-- Regras já combinadas com o financeiro no fechamento da Usine (nov/2026).
insert into public.regras_conciliacao (padrao_texto, tipo, espaco_id, acao, socio, categoria_conta, tipo_entrada, explicacao, created_by_nome)
select v.padrao, v.tipo, e.id, v.acao, v.socio, v.cat, v.te, v.expl, 'Configuração inicial'
from (values
  ('aplicacao rdb', 'saida', 'transferencia', null, null, null, 'Aplicação no RDB: o dinheiro continua sendo da empresa. Não é despesa.'),
  ('resgate rdb', 'entrada', 'transferencia', null, null, null, 'Resgate do RDB: dinheiro da própria empresa voltando. Não é receita.'),
  ('gcr locacao', 'saida', 'retirada_socio', 'Zig', null, null, 'GCR Locação é a empresa do sócio Zig: pagamento de repasse/retirada. Repasse do mês anterior se cair no começo do mês.'),
  ('camilo razuk', 'saida', 'retirada_socio', 'Camilo', null, null, 'Pagamento ao sócio Camilo: repasse/retirada. Repasse do mês anterior se cair no começo do mês.'),
  ('marcelo zekry', 'saida', 'retirada_socio', 'Marcelo MZ', null, null, 'Pagamento ao sócio Marcelo MZ: repasse/retirada. Repasse do mês anterior se cair no começo do mês.'),
  ('bar facil', 'entrada', 'receita', null, null, 'evento', 'Bar Fácil: repasse do bar dos eventos, entra como receita de evento.'),
  ('bar facil', 'saida', 'despesa', null, 'operacional', null, 'Pagamento ao Bar Fácil: despesa de fornecedor.'),
  ('valentine dabus', 'qualquer', 'perguntar', null, null, null, 'Movimento da Valentine Dabus: sempre perguntar ao financeiro do que se trata.')
) as v(padrao, tipo, acao, socio, cat, te, expl)
join public.espacos e on e.nome = 'Usine'
where not exists (select 1 from public.regras_conciliacao r where r.padrao_texto = v.padrao and r.tipo = v.tipo and r.espaco_id = e.id);
