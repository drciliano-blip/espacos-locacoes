-- Buffet EL — anexos do evento (minuta, orçamento, contrato assinado…).
--
-- Usa a mesma tabela files / bucket 'arquivos' do sistema, com module='buffet'
-- e entity_id = buffet_eventos.id. espaco fica nulo: o documento é do buffet,
-- não do espaço, e sócio dos espaços não o enxerga.

alter table public.files drop constraint if exists files_module_check;
alter table public.files add constraint files_module_check
  check (module in ('contas','contratos','agenda','pagamentos','espacos','funcionarios','fichas','receitas','extratos','credenciamento','buffet'));

-- Só quem acessa o buffet vê/mexe nos anexos dele.
drop policy if exists files_buffet_isolado on public.files;
create policy files_buffet_isolado on public.files as restrictive for all to authenticated
  using (module <> 'buffet' or public.get_my_role() in ('admin','financeiro','operacional'))
  with check (module <> 'buffet' or public.get_my_role() in ('admin','financeiro','operacional'));
