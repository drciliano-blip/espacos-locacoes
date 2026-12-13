-- Buffet EL — pagamento do cliente separado ou junto com o aluguel do espaço.
--
-- Junto: o cliente paga um total único; o aluguel (valor fixo, do contrato) é
-- do espaço e o que sobra é do buffet (valor_contratado = total − aluguel).
-- Os valores aqui são só informativos do contrato: nada é lançado nas
-- receitas do espaço a partir desta tabela.

alter table public.buffet_eventos
  add column if not exists forma_pagamento text not null default 'separado',
  add column if not exists valor_total_cliente numeric(12, 2),
  add column if not exists valor_aluguel numeric(12, 2);

alter table public.buffet_eventos drop constraint if exists buffet_eventos_forma_pagamento_check;
alter table public.buffet_eventos add constraint buffet_eventos_forma_pagamento_check
  check (forma_pagamento in ('separado', 'junto'));
