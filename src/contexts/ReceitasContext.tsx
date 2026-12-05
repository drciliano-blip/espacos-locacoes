'use client'

import { exigirAnoValido } from '@/lib/datas-validas'
import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useAtividades } from '@/contexts/AtividadesContext'
import { useFechamentos } from '@/contexts/FechamentosContext'
import { dataEfetivaReceita, periodoFechado, mensagemPeriodoFechado, bloqueioPorFechamento } from '@/lib/fechamento-lock'
import { hojeISO } from '@/lib/utils'
import type { OrigemLancamento } from '@/types'

export interface CategoriaReceita {
  id: string
  slug: string
  nome: string
}

export type TipoEntrada = 'evento' | 'aporte_societario' | 'outras_entradas' | 'retorno_fundo_caixa' | 'aporte_obra'

export interface Receita {
  id: string
  categoriaId: string
  categoriaSlug: string
  categoriaNome: string
  eventoId?: string
  espaco?: string
  cliente?: string
  descricao: string
  data: string
  dataRecebimento?: string
  // Mês (dia 1º) em que o recebimento é contabilizado, quando diferente do
  // mês do pagamento. Ver dataEfetivaReceita.
  dataCompetencia?: string
  valor: number
  status: 'pago' | 'pendente' | 'atrasado'
  metodoPagamento?: string
  observacoes?: string
  parcelaNumero?: number
  parcelaLabel?: string
  tipoEntrada: TipoEntrada
  socioResponsavel?: string
  // Espelham os mesmos campos já existentes em ContaPagar — populados só pelo
  // fluxo de Conciliação Bancária ("Criar lançamento a partir desta
  // movimentação"), nunca pelo formulário normal de Nova Entrada.
  comprovanteInstituicao?: string
  comprovanteIdentificador?: string
  horaRecebimento?: string
  // De onde este lançamento veio (Agenda/Manual/Extrato Bancário/Automático)
  // — ausente em registros criados antes desta coluna existir.
  origem?: OrigemLancamento
}

// Só receita de evento conta como faturamento/receita operacional — aporte
// societário e outras entradas manuais aumentam o caixa, mas não entram em
// nenhum cálculo de faturamento, lucro ou divisão de lucro entre sócios.
export function isReceitaOperacional(r: Receita): boolean {
  return r.tipoEntrada === 'evento'
}

// Mesma ideia do statusEfetivo de Contas a Pagar: parcela não paga com
// vencimento (`data`) já passado conta como atrasada sozinha, sem ninguém
// precisar trocar o status à mão. "atrasado" gravado manualmente continua
// valendo. Qualquer tela que precise saber se uma receita está atrasada usa
// esta função em vez de comparar `r.status` cru.
export function statusEfetivoReceita(r: Receita): Receita['status'] {
  if (r.status === 'pago') return 'pago'
  if (r.status === 'atrasado') return 'atrasado'
  return r.data < hojeISO() ? 'atrasado' : 'pendente'
}

// Parcela de evento cancelado não é cobrada do cliente — fica fora de
// qualquer contagem de atraso (cobrança, sino, Dashboard).
export function receitaEmAtraso(r: Receita, eventosCancelados: ReadonlySet<string>): boolean {
  if (statusEfetivoReceita(r) !== 'atrasado') return false
  return !(r.eventoId && eventosCancelados.has(r.eventoId))
}

interface ReceitaRow {
  id: string
  categoria_id: string
  categoria: { slug: string; nome: string } | null
  evento_id: string | null
  espaco: { nome: string } | null
  cliente: string | null
  descricao: string
  data: string
  data_recebimento: string | null
  data_competencia: string | null
  valor: number | string
  status: string
  metodo_pagamento: string | null
  observacoes: string | null
  parcela_numero: number | null
  parcela_label: string | null
  tipo_entrada: string
  socio_responsavel: string | null
  comprovante_instituicao: string | null
  comprovante_identificador: string | null
  hora_recebimento: string | null
  origem: string | null
}

function fromRow(row: ReceitaRow): Receita {
  return {
    id: row.id,
    categoriaId: row.categoria_id,
    categoriaSlug: row.categoria?.slug ?? 'outros',
    categoriaNome: row.categoria?.nome ?? 'Outros',
    eventoId: row.evento_id ?? undefined,
    espaco: row.espaco?.nome,
    cliente: row.cliente ?? undefined,
    descricao: row.descricao,
    data: row.data,
    dataRecebimento: row.data_recebimento ?? undefined,
    dataCompetencia: row.data_competencia ?? undefined,
    valor: Number(row.valor),
    status: row.status as Receita['status'],
    metodoPagamento: row.metodo_pagamento ?? undefined,
    observacoes: row.observacoes ?? undefined,
    parcelaNumero: row.parcela_numero ?? undefined,
    parcelaLabel: row.parcela_label ?? undefined,
    tipoEntrada: (row.tipo_entrada as TipoEntrada) ?? 'evento',
    socioResponsavel: row.socio_responsavel ?? undefined,
    comprovanteInstituicao: row.comprovante_instituicao ?? undefined,
    comprovanteIdentificador: row.comprovante_identificador ?? undefined,
    horaRecebimento: row.hora_recebimento ?? undefined,
    origem: (row.origem as OrigemLancamento) ?? undefined,
  }
}

export interface NovaReceitaInput {
  categoriaId: string
  eventoId?: string
  espaco?: string
  cliente?: string
  descricao: string
  data: string
  dataRecebimento?: string
  dataCompetencia?: string
  valor: number
  status: Receita['status']
  metodoPagamento?: string
  observacoes?: string
  tipoEntrada?: TipoEntrada
  socioResponsavel?: string
  comprovanteInstituicao?: string
  comprovanteIdentificador?: string
  horaRecebimento?: string
  origem?: OrigemLancamento
}

export interface ParcelaPlano {
  numero: number
  label: string
  data: string
  valor: number
}

interface SyncParcelasInput {
  eventoId: string
  espaco: string
  cliente: string
  parcelas: ParcelaPlano[]
}

// Linha de parcela já gravada, do jeito que o sync a lê pra decidir o que
// mudou e o que continua igual.
interface ParcelaExistente {
  id: string
  parcela_numero: number | null
  status: string
  data: string
  data_recebimento: string | null
  data_competencia: string | null
  valor: number
  parcela_label: string | null
  descricao: string
}

// Compara só o que pesa num período fechado — vencimento, valor e
// identificação. A descrição ("Label — Cliente") fica de fora: renomear o
// cliente do evento muda só o texto, não o dinheiro, e não pode travar o
// plano de um mês fechado. Valor vem do banco como numeric(12,2): compara em
// centavos pra não tropeçar em float.
function parcelaMudou(atual: ParcelaExistente, nova: ParcelaPlano): boolean {
  return atual.data !== nova.data
    || Math.round(atual.valor * 100) !== Math.round(nova.valor * 100)
    || (atual.parcela_label ?? '') !== nova.label
}

// Patch de uma parcela/receita já existente — usado tanto pra "dar baixa"
// quanto pra corrigir qualquer campo depois, mesmo já paga (nenhum campo do
// Plano de Pagamento fica travado só por já ter sido pago).
export interface BaixaReceitaInput {
  status: Receita['status']
  valor?: number
  data?: string
  dataRecebimento?: string
  // undefined = mantém o que está gravado; null = volta a contar no mês do pagamento.
  dataCompetencia?: string | null
  horaRecebimento?: string
  metodoPagamento?: string
  observacoes?: string
  comprovanteInstituicao?: string
  comprovanteIdentificador?: string
  parcelaLabel?: string
  // Sócio que está pagando essa parcela usando o repasse dele (só quando
  // metodoPagamento === 'Repasse Sócio') — grava na coluna socio_responsavel,
  // já existente e usada até aqui só por aportes/retiradas. Ver
  // src/lib/repasse-socio.ts pra quem consome isso pra gerar o repasse.
  socioRepasse?: string
  // Parcela paga com a parte do lucro que um sócio tem a receber em OUTRO (ou
  // no mesmo) espaço — ex.: Zig usa o lucro de outubro da Usine para pagar o
  // aluguel de um evento dele no Espaço Solon. Gera um repasse para o sócio no
  // espaço de origem (src/lib/repasse-socio.ts), que zera/abate o que ele tem
  // a receber lá sem aparecer como retirada do mês.
  lucroSocio?: { espaco: string; socio: string; mesReferencia: string; dataRepasse: string }
  // Pagamento parcial: o cliente pagou só `valor`; a diferença vira uma nova
  // parcela pendente "(restante)" no mesmo evento, com o mesmo vencimento.
  valorRestante?: number
}

// Edição completa — usada pelo formulário de editar uma entrada manual
// (Aporte Societário / Outras Entradas / Receita de Evento cadastrada à mão).
export interface EditarReceitaInput {
  categoriaId: string
  espaco?: string
  cliente?: string
  descricao: string
  data: string
  dataRecebimento?: string
  dataCompetencia?: string | null
  valor: number
  status: Receita['status']
  metodoPagamento?: string
  observacoes?: string
  tipoEntrada: TipoEntrada
  socioResponsavel?: string
}

interface ReceitasContextValue {
  receitas: Receita[]
  categorias: CategoriaReceita[]
  loading: boolean
  addReceita: (input: NovaReceitaInput) => Promise<Receita>
  syncParcelasDoEvento: (input: SyncParcelasInput) => Promise<void>
  updateReceita: (id: string, patch: BaixaReceitaInput) => Promise<void>
  editarReceita: (id: string, patch: EditarReceitaInput) => Promise<void>
  deleteReceita: (id: string) => Promise<void>
  // Relê do banco — usado depois de exclusões feitas direto no banco (ex.: excluir_evento).
  recarregar: () => Promise<void>
}

const ReceitasContext = createContext<ReceitasContextValue | null>(null)

const SELECT = '*, categoria:categorias_receita(slug, nome), espaco:espacos(nome)'

export function ReceitasProvider({ children }: { children: ReactNode }) {
  const { logAtividade } = useAtividades()
  const { fechamentos } = useFechamentos()
  const [receitas, setReceitas] = useState<Receita[]>([])
  const [categorias, setCategorias] = useState<CategoriaReceita[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const supabase = createClient()
    const [{ data: receitasData }, { data: categoriasData }] = await Promise.all([
      supabase.from('receitas').select(SELECT).order('data', { ascending: false }),
      supabase.from('categorias_receita').select('id, slug, nome').eq('ativo', true).order('ordem'),
    ])
    setReceitas(((receitasData as unknown as ReceitaRow[]) ?? []).map(fromRow))
    setCategorias((categoriasData as CategoriaReceita[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function addReceita(input: NovaReceitaInput): Promise<Receita> {
    exigirAnoValido({ 'Data': input.data, 'Data de recebimento': input.dataRecebimento, 'Data de competência': input.dataCompetencia })
    const bloqueio = bloqueioPorFechamento(fechamentos, null, { espaco: input.espaco, pago: input.status === 'pago', data: dataEfetivaReceita(input) })
    if (bloqueio) throw new Error(mensagemPeriodoFechado(bloqueio))

    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()

    let espacoId: string | null = null
    if (input.espaco) {
      const { data: espacoRow } = await supabase.from('espacos').select('id').eq('nome', input.espaco).single()
      espacoId = espacoRow?.id ?? null
    }

    const { data, error } = await supabase
      .from('receitas')
      .insert({
        categoria_id: input.categoriaId,
        evento_id: input.eventoId ?? null,
        espaco_id: espacoId,
        cliente: input.cliente ?? null,
        descricao: input.descricao,
        data: input.data,
        data_recebimento: input.dataRecebimento ?? null,
        data_competencia: input.dataCompetencia ?? null,
        valor: input.valor,
        status: input.status,
        metodo_pagamento: input.metodoPagamento ?? null,
        observacoes: input.observacoes ?? null,
        tipo_entrada: input.tipoEntrada ?? 'evento',
        socio_responsavel: input.socioResponsavel ?? null,
        comprovante_instituicao: input.comprovanteInstituicao ?? null,
        comprovante_identificador: input.comprovanteIdentificador ?? null,
        hora_recebimento: input.horaRecebimento ?? null,
        origem: input.origem ?? 'manual',
        created_by: user?.id ?? null,
      })
      .select(SELECT)
      .single()

    if (error) throw error
    const nova = fromRow(data as unknown as ReceitaRow)
    setReceitas(prev => [nova, ...prev])
    try {
      const acao = nova.tipoEntrada === 'aporte_societario' ? 'Aporte societário lançado'
        : nova.tipoEntrada === 'outras_entradas' ? 'Entrada lançada'
        : 'Receita lançada'
      await logAtividade({ tipo: 'financeiro', acao, detalhes: `${nova.categoriaNome} — ${nova.descricao}`, espaco: nova.espaco })
    } catch {
      // log é secundário, não deve impedir o lançamento da receita
    }
    return nova
  }

  async function syncParcelasDoEvento(input: SyncParcelasInput) {
    for (const p of input.parcelas) exigirAnoValido({ [`Vencimento da parcela "${p.label ?? ''}"`]: p.data })
    const supabase = createClient()

    const { data: categoriaRow } = await supabase.from('categorias_receita').select('id').eq('slug', 'aluguel').single()
    if (!categoriaRow) return

    let espacoId: string | null = null
    if (input.espaco) {
      const { data: espacoRow } = await supabase.from('espacos').select('id').eq('nome', input.espaco).single()
      espacoId = espacoRow?.id ?? null
    }

    const { data: existingRows } = await supabase
      .from('receitas')
      .select('id, parcela_numero, status, data, data_recebimento, data_competencia, valor, parcela_label, descricao')
      .eq('evento_id', input.eventoId)
      .eq('categoria_id', categoriaRow.id)

    const existing = (existingRows ?? []) as ParcelaExistente[]
    const numerosNoPlano = new Set(input.parcelas.map(p => p.numero))

    // Valida a trava de período fechado ANTES de mexer em qualquer linha —
    // tudo ou nada, pra nunca deixar o plano pela metade sincronizado.
    //
    // O que a trava protege é dinheiro já reconhecido num período fechado, e
    // só parcela PAGA é dinheiro reconhecido: todo número do fechamento (ver
    // fechamento-calc.ts) soma exclusivamente status 'pago', então parcela
    // pendente vale R$ 0,00 em qualquer período — mover, renomear ou remover
    // uma delas não muda nada do que já foi fechado e distribuído aos sócios.
    // Travar a edição de uma pendente por causa da data era falso positivo:
    // impedia acertar o plano do mês corrente por causa de uma linha em
    // aberto que não pesava nada no mês anterior. A trava faz o trabalho de
    // verdade na hora da baixa (updateReceita), que é quando o dinheiro passa
    // a contar no período.
    //
    // Entre as pagas, só entra na validação a que de fato muda: salvar o
    // plano reescreve todas as linhas, mas reescrever uma parcela com o mesmo
    // conteúdo não altera nada de um período fechado.
    for (const parcela of input.parcelas) {
      const match = existing.find(e => e.parcela_numero === parcela.numero)
      if (!match || match.status !== 'pago') continue
      if (!parcelaMudou(match, parcela)) continue
      // Parcela paga que muda: olha os dois lados — o período de onde o
      // dinheiro sai (data efetiva atual) e o período pra onde vai (novo
      // vencimento), senão dava pra empurrar valor pra dentro de um mês
      // fechado sem o sistema perceber.
      const datasChecagem = [
        dataEfetivaReceita({ status: match.status as Receita['status'], data: match.data, dataRecebimento: match.data_recebimento ?? undefined, dataCompetencia: match.data_competencia }),
        parcela.data,
      ]
      for (const dataChecagem of datasChecagem) {
        const bloqueio = periodoFechado(fechamentos, input.espaco, dataChecagem)
        if (bloqueio) throw new Error(mensagemPeriodoFechado(bloqueio))
      }
    }
    // Parcela paga que SAI do plano precisa da mesma checagem: remover uma
    // baixa é tirar dinheiro já reconhecido: se a data efetiva dela cai num
    // período fechado, o resultado e o repasse aos sócios daquele mês mudariam
    // depois de fechados. As pendentes que saem não precisam — valem R$ 0,00
    // em qualquer período (ver fechamento-calc.ts).
    for (const row of existing) {
      if (row.parcela_numero === null || numerosNoPlano.has(row.parcela_numero)) continue
      if (row.status !== 'pago') continue
      const dataChecagem = dataEfetivaReceita({
        status: row.status as Receita['status'],
        data: row.data,
        dataRecebimento: row.data_recebimento ?? undefined,
        dataCompetencia: row.data_competencia,
      })
      const bloqueio = periodoFechado(fechamentos, input.espaco, dataChecagem)
      if (bloqueio) throw new Error(mensagemPeriodoFechado(bloqueio))
    }

    for (const parcela of input.parcelas) {
      const match = existing.find(e => e.parcela_numero === parcela.numero)
      const payload = {
        categoria_id: categoriaRow.id,
        evento_id: input.eventoId,
        espaco_id: espacoId,
        cliente: input.cliente,
        descricao: `${parcela.label} — ${input.cliente}`,
        data: parcela.data,
        valor: parcela.valor,
        parcela_numero: parcela.numero,
        parcela_label: parcela.label,
        tipo_entrada: 'evento',
        origem: 'agenda',
      }
      // Erro de banco (RLS, constraint) precisa estourar: engolido, o plano
      // voltava "salvo" com a parcela faltando e sem nenhuma pista do motivo.
      const { error } = match
        ? await supabase.from('receitas').update(payload).eq('id', match.id)
        : await supabase.from('receitas').insert({ ...payload, status: 'pendente' })
      if (error) throw new Error(`Não foi possível gravar a parcela "${parcela.label}": ${error.message}`)
    }

    // Remove as parcelas que saíram do plano, pagas inclusive. Antes a paga era
    // pulada em silêncio: a tela dizia "plano salvo" e a linha continuava lá,
    // sem explicação. Quem lança uma baixa errada (cobrança em duplicidade, por
    // exemplo) precisa conseguir desfazer; o que de fato protege o histórico é
    // a trava de período fechado, validada acima.
    for (const row of existing) {
      if (row.parcela_numero !== null && !numerosNoPlano.has(row.parcela_numero)) {
        const { error } = await supabase.from('receitas').delete().eq('id', row.id)
        if (error) throw new Error(`Não foi possível remover a parcela "${row.parcela_label ?? row.descricao}": ${error.message}`)
      }
    }

    await load()
  }

  async function updateReceita(id: string, patch: BaixaReceitaInput) {
    exigirAnoValido({ 'Vencimento': patch.data, 'Data de pagamento': patch.dataRecebimento, 'Data de competência': patch.dataCompetencia })
    const existente = receitas.find(r => r.id === id)
    if (existente) {
      const bloqueio = bloqueioPorFechamento(fechamentos, { espaco: existente.espaco, pago: existente.status === 'pago', data: dataEfetivaReceita(existente) }, {
        espaco: existente.espaco,
        pago: patch.status === 'pago',
        data: dataEfetivaReceita({
          status: patch.status, data: patch.data ?? existente.data, dataRecebimento: patch.dataRecebimento,
          dataCompetencia: patch.dataCompetencia !== undefined ? patch.dataCompetencia : existente.dataCompetencia,
        }),
      })
      if (bloqueio) throw new Error(mensagemPeriodoFechado(bloqueio))
    }

    const supabase = createClient()
    const payload = {
      status: patch.status,
      valor: patch.valor,
      data: patch.data,
      data_recebimento: patch.dataRecebimento ?? null,
      hora_recebimento: patch.horaRecebimento ?? null,
      metodo_pagamento: patch.metodoPagamento ?? null,
      observacoes: patch.observacoes ?? null,
      comprovante_instituicao: patch.comprovanteInstituicao ?? null,
      comprovante_identificador: patch.comprovanteIdentificador ?? null,
      parcela_label: patch.parcelaLabel ?? null,
      socio_responsavel: patch.socioRepasse ?? null,
      ...(patch.dataCompetencia !== undefined ? { data_competencia: patch.dataCompetencia } : {}),
    }
    const parcial = !!patch.valorRestante && patch.valorRestante > 0
    // A descrição da parcela segue o padrão do Plano de Pagamento ("Label — Cliente");
    // mantê-la em dia evita que salvar o plano depois veja a parcela paga como "mudada".
    const descricaoParcial = parcial && existente?.cliente && patch.parcelaLabel ? `${patch.parcelaLabel} — ${existente.cliente}` : undefined
    const { data, error } = await supabase.from('receitas')
      .update(descricaoParcial ? { ...payload, descricao: descricaoParcial } : payload)
      .eq('id', id).select(SELECT).single()
    if (error) throw error
    const atualizada = fromRow(data as unknown as ReceitaRow)
    setReceitas(prev => prev.map(r => (r.id === id ? atualizada : r)))

    if (parcial) {
      const raw = data as unknown as { categoria_id: string; evento_id: string | null; espaco_id: string | null; cliente: string | null; tipo_entrada: string; data: string; data_competencia: string | null }
      let proximoNumero: number | null = null
      if (raw.evento_id) {
        const { data: ultima } = await supabase.from('receitas').select('parcela_numero')
          .eq('evento_id', raw.evento_id).not('parcela_numero', 'is', null)
          .order('parcela_numero', { ascending: false }).limit(1).maybeSingle()
        proximoNumero = ((ultima?.parcela_numero as number | undefined) ?? 0) + 1
      }
      const base = (patch.parcelaLabel ?? atualizada.descricao).replace(/\s*\(parcial\)$/, '')
      const labelRestante = `${base} (restante)`
      const { data: nova, error: erroNova } = await supabase.from('receitas').insert({
        categoria_id: raw.categoria_id,
        evento_id: raw.evento_id,
        espaco_id: raw.espaco_id,
        cliente: raw.cliente,
        descricao: raw.cliente ? `${labelRestante} — ${raw.cliente}` : labelRestante,
        data: raw.data,
        valor: Math.round(patch.valorRestante! * 100) / 100,
        status: 'pendente',
        parcela_numero: proximoNumero,
        parcela_label: labelRestante,
        tipo_entrada: raw.tipo_entrada,
        // O restante é da mesma parcela: conta no mesmo mês escolhido.
        data_competencia: raw.data_competencia,
        origem: 'manual',
      }).select(SELECT).single()
      if (erroNova) throw new Error(`Pagamento parcial registrado, mas não foi possível criar a parcela do restante: ${erroNova.message}`)
      setReceitas(prev => [fromRow(nova as unknown as ReceitaRow), ...prev])
    }
    try {
      await logAtividade({ tipo: 'financeiro', acao: 'Baixa registrada', detalhes: `${atualizada.descricao} — ${atualizada.status}`, espaco: atualizada.espaco })
    } catch {
      // log é secundário, não deve impedir a baixa
    }
  }

  async function editarReceita(id: string, patch: EditarReceitaInput) {
    exigirAnoValido({ 'Data': patch.data, 'Data de recebimento': patch.dataRecebimento, 'Data de competência': patch.dataCompetencia })
    const existente = receitas.find(r => r.id === id)
    if (existente) {
      const bloqueio = bloqueioPorFechamento(fechamentos, { espaco: existente.espaco, pago: existente.status === 'pago', data: dataEfetivaReceita(existente) }, {
        espaco: patch.espaco ?? existente.espaco,
        pago: patch.status === 'pago',
        data: dataEfetivaReceita({
          status: patch.status, data: patch.data, dataRecebimento: patch.dataRecebimento,
          dataCompetencia: patch.dataCompetencia !== undefined ? patch.dataCompetencia : existente.dataCompetencia,
        }),
      })
      if (bloqueio) throw new Error(mensagemPeriodoFechado(bloqueio))
    }

    const supabase = createClient()
    let espacoId: string | null = null
    if (patch.espaco) {
      const { data: espacoRow } = await supabase.from('espacos').select('id').eq('nome', patch.espaco).single()
      espacoId = espacoRow?.id ?? null
    }

    const { data, error } = await supabase
      .from('receitas')
      .update({
        categoria_id: patch.categoriaId,
        espaco_id: espacoId,
        cliente: patch.cliente ?? null,
        descricao: patch.descricao,
        data: patch.data,
        data_recebimento: patch.dataRecebimento ?? null,
        valor: patch.valor,
        status: patch.status,
        metodo_pagamento: patch.metodoPagamento ?? null,
        observacoes: patch.observacoes ?? null,
        tipo_entrada: patch.tipoEntrada,
        socio_responsavel: patch.socioResponsavel ?? null,
        ...(patch.dataCompetencia !== undefined ? { data_competencia: patch.dataCompetencia } : {}),
      })
      .eq('id', id)
      .select(SELECT)
      .single()

    if (error) throw error
    const atualizada = fromRow(data as unknown as ReceitaRow)
    setReceitas(prev => prev.map(r => (r.id === id ? atualizada : r)))
    try {
      await logAtividade({ tipo: 'financeiro', acao: 'Entrada editada', detalhes: `${atualizada.categoriaNome} — ${atualizada.descricao}`, espaco: atualizada.espaco })
    } catch {
      // log é secundário, não deve impedir a edição
    }
  }

  async function deleteReceita(id: string) {
    const alvo = receitas.find(r => r.id === id)
    if (alvo) {
      const bloqueio = bloqueioPorFechamento(fechamentos, { espaco: alvo.espaco, pago: alvo.status === 'pago', data: dataEfetivaReceita(alvo) }, null)
      if (bloqueio) throw new Error(mensagemPeriodoFechado(bloqueio))
    }
    const supabase = createClient()
    const { data: apagadas, error } = await supabase.from('receitas').delete().eq('id', id).select('id')
    if (error) throw error
    if (!apagadas?.length) throw new Error('Você não tem permissão para excluir este lançamento.')
    setReceitas(prev => prev.filter(r => r.id !== id))
    if (alvo) {
      try {
        await logAtividade({ tipo: 'financeiro', acao: 'Entrada excluída', detalhes: `${alvo.categoriaNome} — ${alvo.descricao}`, espaco: alvo.espaco })
      } catch {
        // log é secundário, não deve impedir a exclusão já concluída
      }
    }
  }

  return (
    <ReceitasContext.Provider value={{ receitas, categorias, loading, addReceita, syncParcelasDoEvento, updateReceita, editarReceita, deleteReceita, recarregar: load }}>
      {children}
    </ReceitasContext.Provider>
  )
}

export function useReceitas(): ReceitasContextValue {
  const ctx = useContext(ReceitasContext)
  if (!ctx) throw new Error('useReceitas must be used inside ReceitasProvider')
  return ctx
}
