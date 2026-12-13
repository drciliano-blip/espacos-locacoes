// Buffet EL — eventos realizados: entradas, saídas, staff e menu servido.
// Lê e grava SÓ buffet_eventos / buffet_lancamentos / buffet_staff (migration
// 0057). Nada daqui entra no financeiro dos espaços.

import { createClient } from '@/lib/supabase/client'

export type StatusEventoBuffet = 'confirmado' | 'realizado' | 'cancelado'
export const STATUS_EVENTO_LABEL: Record<StatusEventoBuffet, string> = {
  confirmado: 'Confirmado', realizado: 'Realizado', cancelado: 'Cancelado',
}
export const STATUS_EVENTO_CLASS: Record<StatusEventoBuffet, string> = {
  confirmado: 'bg-sky-500/10 text-sky-600 border-sky-500/20',
  realizado: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
  cancelado: 'bg-red-500/10 text-red-500 border-red-500/20',
}

export type TipoLancamento = 'entrada' | 'saida'
export const CATEGORIAS_ENTRADA: Record<string, string> = {
  cliente: 'Pagamento do cliente', extra: 'Extra vendido no evento', outros: 'Outras entradas',
}
export const CATEGORIAS_SAIDA: Record<string, string> = {
  alimentos: 'Alimentos', bebidas: 'Bebidas', gelo_carvao: 'Gelo e carvão', descartaveis: 'Descartáveis',
  taxa_espaco: 'Taxa ao espaço', equipamentos: 'Equipamentos e utensílios', mao_de_obra: 'Mão de obra terceirizada', transporte: 'Transporte', outros: 'Outras saídas',
}
export const FUNCOES_STAFF = ['Cozinheiro(a)', 'Churrasqueiro', 'Auxiliar de cozinha', 'Garçom', 'Bartender', 'Copeira', 'Coordenador(a)', 'Montagem', 'Limpeza']

export interface BuffetEvento {
  id: string
  numero: number
  status: StatusEventoBuffet
  clienteNome: string
  nomeEvento?: string
  tipoEvento?: string
  dataEvento: string
  horaInicio?: string
  horaFim?: string
  // Espaço onde o buffet serve (só agenda — não liga ao financeiro do espaço).
  espacoId?: string
  local?: string
  convidados?: number
  valorContratado?: number
  // Junto: cliente paga um total único; aluguel (fixo) é do espaço e o resto
  // (valorContratado) é do buffet. Só informativo — não lança nada no espaço.
  formaPagamento: 'separado' | 'junto'
  valorTotalCliente?: number
  valorAluguel?: number
  orcamentoId?: string
  comidas: string[]
  bebidas: string[]
  extras: string[]
  cardapioDetalhe?: string
  observacoes?: string
  createdByNome?: string
}
export type EventoInput = Omit<BuffetEvento, 'id' | 'numero' | 'createdByNome'>

export interface BuffetLancamento {
  id: string
  eventoId: string
  tipo: TipoLancamento
  categoria: string
  data: string
  pessoa?: string
  descricao: string
  valor: number
  status: 'pago' | 'pendente'
  conta?: string
  origem?: string
  observacoes?: string
}
export type LancamentoInput = Omit<BuffetLancamento, 'id'>

export interface BuffetStaff {
  id: string
  eventoId: string
  nome: string
  funcao?: string
  valor: number
  pago: boolean
  dataPagamento?: string
  conta?: string
  origem?: string
  observacoes?: string
}
export type StaffInput = Omit<BuffetStaff, 'id'>

/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: any): number | undefined => (v === null || v === undefined ? undefined : Number(v))
const str = (v: any): string | undefined => (v === null || v === undefined || v === '' ? undefined : String(v))

function eventoFromRow(r: any): BuffetEvento {
  return {
    id: r.id, numero: r.numero, status: r.status, clienteNome: r.cliente_nome, nomeEvento: str(r.nome_evento),
    tipoEvento: str(r.tipo_evento), dataEvento: r.data_evento, horaInicio: str(r.hora_inicio)?.slice(0, 5), horaFim: str(r.hora_fim)?.slice(0, 5),
    espacoId: str(r.espaco_id), local: str(r.local), convidados: num(r.convidados),
    valorContratado: num(r.valor_contratado),
    formaPagamento: r.forma_pagamento === 'junto' ? 'junto' : 'separado', valorTotalCliente: num(r.valor_total_cliente), valorAluguel: num(r.valor_aluguel),
    orcamentoId: str(r.orcamento_id),
    comidas: r.comidas ?? [], bebidas: r.bebidas ?? [], extras: r.extras ?? [],
    cardapioDetalhe: str(r.cardapio_detalhe), observacoes: str(r.observacoes), createdByNome: str(r.created_by_nome),
  }
}
function lancamentoFromRow(r: any): BuffetLancamento {
  return {
    id: r.id, eventoId: r.evento_id, tipo: r.tipo, categoria: r.categoria, data: r.data, pessoa: str(r.pessoa),
    descricao: r.descricao, valor: Number(r.valor), status: r.status, conta: str(r.conta), origem: str(r.origem), observacoes: str(r.observacoes),
  }
}
function staffFromRow(r: any): BuffetStaff {
  return {
    id: r.id, eventoId: r.evento_id, nome: r.nome, funcao: str(r.funcao), valor: Number(r.valor), pago: r.pago,
    dataPagamento: str(r.data_pagamento), conta: str(r.conta), origem: str(r.origem), observacoes: str(r.observacoes),
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function eventoToRow(e: Partial<EventoInput>) {
  const map: [keyof EventoInput, string][] = [
    ['status', 'status'], ['clienteNome', 'cliente_nome'], ['nomeEvento', 'nome_evento'], ['tipoEvento', 'tipo_evento'],
    ['dataEvento', 'data_evento'], ['horaInicio', 'hora_inicio'], ['horaFim', 'hora_fim'], ['espacoId', 'espaco_id'], ['local', 'local'], ['convidados', 'convidados'], ['valorContratado', 'valor_contratado'], ['formaPagamento', 'forma_pagamento'], ['valorTotalCliente', 'valor_total_cliente'], ['valorAluguel', 'valor_aluguel'],
    ['orcamentoId', 'orcamento_id'], ['comidas', 'comidas'], ['bebidas', 'bebidas'], ['extras', 'extras'],
    ['cardapioDetalhe', 'cardapio_detalhe'], ['observacoes', 'observacoes'],
  ]
  const row: Record<string, unknown> = {}
  for (const [k, col] of map) if (k in e) row[col] = e[k] ?? null
  return row
}
const lancamentoToRow = (l: LancamentoInput) => ({
  evento_id: l.eventoId, tipo: l.tipo, categoria: l.categoria, data: l.data, pessoa: l.pessoa ?? null, descricao: l.descricao,
  valor: l.valor, status: l.status, conta: l.conta ?? null, origem: l.origem ?? null, observacoes: l.observacoes ?? null,
})
const staffToRow = (s: StaffInput) => ({
  evento_id: s.eventoId, nome: s.nome, funcao: s.funcao ?? null, valor: s.valor, pago: s.pago,
  data_pagamento: s.dataPagamento ?? null, conta: s.conta ?? null, origem: s.origem ?? null, observacoes: s.observacoes ?? null,
})

export async function carregarEventosBuffet(): Promise<{ eventos: BuffetEvento[]; lancamentos: BuffetLancamento[]; staff: BuffetStaff[] }> {
  const sb = createClient()
  const [ev, la, st] = await Promise.all([
    sb.from('buffet_eventos').select('*').order('data_evento', { ascending: false }),
    sb.from('buffet_lancamentos').select('*').order('data'),
    sb.from('buffet_staff').select('*').order('created_at'),
  ])
  if (ev.error) throw ev.error
  if (la.error) throw la.error
  if (st.error) throw st.error
  return { eventos: (ev.data ?? []).map(eventoFromRow), lancamentos: (la.data ?? []).map(lancamentoFromRow), staff: (st.data ?? []).map(staffFromRow) }
}

export async function salvarEventoBuffet(e: EventoInput, id?: string, autorNome?: string): Promise<BuffetEvento> {
  const sb = createClient()
  const q = id
    ? sb.from('buffet_eventos').update({ ...eventoToRow(e), updated_at: new Date().toISOString() }).eq('id', id)
    : sb.from('buffet_eventos').insert({ ...eventoToRow(e), created_by_nome: autorNome ?? null })
  const { data, error } = await q.select('*').single()
  if (error) throw error
  return eventoFromRow(data)
}

export async function salvarLancamentoBuffet(l: LancamentoInput, id?: string): Promise<BuffetLancamento> {
  const sb = createClient()
  const q = id ? sb.from('buffet_lancamentos').update(lancamentoToRow(l)).eq('id', id) : sb.from('buffet_lancamentos').insert(lancamentoToRow(l))
  const { data, error } = await q.select('*').single()
  if (error) throw error
  return lancamentoFromRow(data)
}

export async function excluirLancamentoBuffet(id: string): Promise<void> {
  const { error } = await createClient().from('buffet_lancamentos').delete().eq('id', id)
  if (error) throw error
}

export async function salvarStaffBuffet(s: StaffInput, id?: string): Promise<BuffetStaff> {
  const sb = createClient()
  const q = id ? sb.from('buffet_staff').update(staffToRow(s)).eq('id', id) : sb.from('buffet_staff').insert(staffToRow(s))
  const { data, error } = await q.select('*').single()
  if (error) throw error
  return staffFromRow(data)
}

export async function excluirStaffBuffet(id: string): Promise<void> {
  const { error } = await createClient().from('buffet_staff').delete().eq('id', id)
  if (error) throw error
}

export interface ResumoEvento { entradas: number; saidas: number; staff: number; resultado: number; aReceber: number; aPagar: number }

// Resultado do evento = entradas recebidas − saídas pagas − staff. O que está
// pendente aparece à parte (a receber / a pagar), sem entrar no resultado.
export function resumirEvento(eventoId: string, lancamentos: BuffetLancamento[], staff: BuffetStaff[]): ResumoEvento {
  const doEvento = lancamentos.filter(l => l.eventoId === eventoId)
  const soma = (f: (l: BuffetLancamento) => boolean) => doEvento.filter(f).reduce((s, l) => s + l.valor, 0)
  const equipe = staff.filter(s => s.eventoId === eventoId)
  const entradas = soma(l => l.tipo === 'entrada' && l.status === 'pago')
  const saidas = soma(l => l.tipo === 'saida' && l.status === 'pago')
  const staffPago = equipe.filter(s => s.pago).reduce((s, x) => s + x.valor, 0)
  return {
    entradas, saidas, staff: staffPago, resultado: entradas - saidas - staffPago,
    aReceber: soma(l => l.tipo === 'entrada' && l.status === 'pendente'),
    aPagar: soma(l => l.tipo === 'saida' && l.status === 'pendente') + equipe.filter(s => !s.pago).reduce((s, x) => s + x.valor, 0),
  }
}

export interface LocacaoNoDia { cliente: string; nomeEvento?: string; status: string; horaInicio?: string; horaFim?: string }

// Locações do espaço na data (tabela eventos dos espaços) — só leitura, para o
// operador ver se o espaço está reservado. Nenhum valor financeiro é lido.
export async function locacoesDoEspacoNoDia(espacoId: string, data: string): Promise<LocacaoNoDia[]> {
  const { data: rows, error } = await createClient().from('eventos')
    .select('cliente, nome_evento, status, hora_inicio, hora_fim')
    .eq('espaco_id', espacoId).eq('data', data).neq('status', 'cancelado')
  if (error) throw error
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  return (rows ?? []).map((r: any) => ({
    cliente: r.cliente, nomeEvento: str(r.nome_evento), status: r.status,
    horaInicio: str(r.hora_inicio)?.slice(0, 5), horaFim: str(r.hora_fim)?.slice(0, 5),
  }))
}

export const MODELO_MINUTA_ID = 'modelo_minuta'

// Gera a minuta do evento a partir do modelo do buffet (PDF) — mesmo gerador
// das minutas dos espaços, com o contexto de buffet. Devolve o texto final.
export async function gerarMinutaBuffet(fileId: string, variaveis: Record<string, string>, onProgresso?: (n: number) => void): Promise<string> {
  const res = await fetch('/api/generate-contract-from-minuta', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId, variaveis, contexto: 'buffet' }),
  })
  if (!res.ok || (res.headers.get('content-type') ?? '').includes('application/json')) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error ?? 'Erro ao gerar a minuta.')
  }
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let texto = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    texto += decoder.decode(value, { stream: true })
    onProgresso?.(texto.length)
  }
  texto += decoder.decode()
  const i = texto.indexOf('\u0000ERRO:')
  if (i >= 0) throw new Error(texto.slice(i + 6) || 'Erro ao gerar a minuta.')
  if (!texto.trim()) throw new Error('A IA não retornou nenhum texto.')
  return texto
}
