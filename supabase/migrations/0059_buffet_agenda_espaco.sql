-- Buffet EL — agenda por espaço e menus Jantar completo / Coffee break.
--
-- espaco_id só diz ONDE o buffet serve; não liga o buffet ao financeiro do
-- espaço (receitas/contas_pagar continuam intocadas). Evento fora dos nossos
-- espaços fica com espaco_id nulo e o endereço em "local".

alter table public.buffet_eventos
  add column if not exists espaco_id uuid references public.espacos(id) on delete set null,
  add column if not exists hora_inicio time,
  add column if not exists hora_fim time;

create index if not exists buffet_eventos_espaco_data_idx on public.buffet_eventos (espaco_id, data_evento);

-- Eventos já lançados com o nome do espaço em "local" passam a apontar para ele.
update public.buffet_eventos b
   set espaco_id = e.id
  from public.espacos e
 where b.espaco_id is null and lower(trim(b.local)) = lower(e.nome);

-- Novas opções de menu (grupo comida).
insert into public.buffet_opcoes (grupo, nome, descricao, ordem)
select v.grupo, v.nome, v.descricao, v.ordem
  from (values
    ('comida', 'Jantar completo', 'Entrada, prato principal com acompanhamentos e sobremesa', 3),
    ('comida', 'Coffee break', 'Café, chás, sucos, salgados de forno, bolos e frutas', 4)
  ) as v(grupo, nome, descricao, ordem)
 where not exists (select 1 from public.buffet_opcoes o where o.grupo = v.grupo and lower(o.nome) = lower(v.nome));
