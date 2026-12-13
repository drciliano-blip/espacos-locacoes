'use client'

// Ficha do evento do buffet: dados, menu servido, entradas, saídas e staff.
// Os dados e o menu se salvam juntos; entradas, saídas e staff se salvam linha
// a linha (só depois que o evento existe).

import { useEffect, useMemo, useState } from 'react'
import { X, Save, Plus, Pencil, Trash2 } from 'lucide-react'
import { formatCurrency, formatDate, hojeISO, mensagemDeErro, parseCurrencyBR } from '@/lib/utils'
import { useEspacos } from '@/contexts/EspacosContext'
import type { BuffetOpcao, BuffetOrcamento, GrupoOpcao } from '@/lib/buffet'
import {
  CATEGORIAS_ENTRADA, CATEGORIAS_SAIDA, FUNCOES_STAFF, STATUS_EVENTO_LABEL, resumirEvento,
  excluirLancamentoBuffet, excluirStaffBuffet, locacoesDoEspacoNoDia, type LocacaoNoDia, salvarEventoBuffet, salvarLancamentoBuffet, salvarStaffBuffet,
  type BuffetEvento, type BuffetLancamento, type BuffetStaff, type EventoInput, type StatusEventoBuffet, type TipoLancamento,
} from '@/lib/buffet-eventos'
import AnexosBuffet from './AnexosBuffet'

const inputCls = 'w-full rounded-lg border border-app-border2 bg-app-surface2 px-2.5 py-1.5 text-sm text-app-text focus:outline-none'
const OUTRO = 'outro'

// Dados do evento que a IA troca no modelo de minuta do buffet.
function variaveisMinuta(e: BuffetEvento, espacoNome?: string): Record<string, string> {
  const v = (x?: number) => (x === undefined ? '' : formatCurrency(x))
  return {
    'Contratante (cliente)': e.clienteNome,
    'Nome do evento': e.nomeEvento ?? '',
    'Tipo de evento': e.tipoEvento ?? '',
    'Data do evento': formatDate(e.dataEvento),
    'Horário': e.horaInicio ? `${e.horaInicio}${e.horaFim ? ` às ${e.horaFim}` : ''}` : '',
    'Local do evento': espacoNome ?? e.local ?? '',
    'Número de convidados': e.convidados ? String(e.convidados) : '',
    'Comidas': e.comidas.join(', '),
    'Bebidas': e.bebidas.join(', '),
    'Extras e serviços': e.extras.join(', '),
    'Detalhe do cardápio': e.cardapioDetalhe ?? '',
    'Forma de pagamento': e.formaPagamento === 'junto' ? 'Pagamento único junto com o aluguel do espaço' : 'Pagamento separado do aluguel do espaço',
    'Valor total pago pelo cliente': e.formaPagamento === 'junto' ? v(e.valorTotalCliente) : '',
    'Aluguel do espaço (valor fixo, do espaço)': e.formaPagamento === 'junto' ? v(e.valorAluguel) : '',
    'Valor do buffet': v(e.valorContratado),
  }
}
const moeda = (v?: number) => (v === undefined ? '' : formatCurrency(v).replace(/^R\$\s*/, ''))

function Campo({ label, obrig, erro, children, className }: { label: string; obrig?: boolean; erro?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className={`text-xs mb-0.5 block ${erro ? 'text-red-500' : 'text-app-subtle'}`}>{label}{obrig && <span className="text-red-400 ml-0.5">*</span>}</label>
      {children}
    </div>
  )
}

interface FormEvento {
  status: StatusEventoBuffet; clienteNome: string; nomeEvento: string; tipoEvento: string; dataEvento: string; horaInicio: string; horaFim: string
  espacoId: string; local: string
  convidados: string; valorContratado: string; formaPagamento: 'separado' | 'junto'; valorTotalCliente: string; valorAluguel: string; orcamentoId: string; comidas: string[]; bebidas: string[]; extras: string[]
  cardapioDetalhe: string; observacoes: string
}
const formEvento = (e?: Partial<BuffetEvento>): FormEvento => ({
  status: e?.status ?? 'confirmado', clienteNome: e?.clienteNome ?? '', nomeEvento: e?.nomeEvento ?? '', tipoEvento: e?.tipoEvento ?? '',
  dataEvento: e?.dataEvento ?? '', horaInicio: e?.horaInicio ?? '', horaFim: e?.horaFim ?? '',
  espacoId: e?.espacoId ?? (e && !e.espacoId && e.local ? OUTRO : ''), local: e?.espacoId ? '' : (e?.local ?? ''), convidados: e?.convidados ? String(e.convidados) : '',
  valorContratado: moeda(e?.valorContratado), formaPagamento: e?.formaPagamento ?? 'separado',
  valorTotalCliente: moeda(e?.valorTotalCliente), valorAluguel: moeda(e?.valorAluguel), orcamentoId: e?.orcamentoId ?? '', comidas: e?.comidas ?? [], bebidas: e?.bebidas ?? [],
  extras: e?.extras ?? [], cardapioDetalhe: e?.cardapioDetalhe ?? '', observacoes: e?.observacoes ?? '',
})

export default function EventoBuffetModal({ evento, eventos = [], dataInicial, opcoes, orcamentos, lancamentos, staff, podeExcluir, autorNome, onClose, onEvento, onLancamento, onLancamentoExcluido, onStaff, onStaffExcluido }: {
  evento?: BuffetEvento
  eventos?: BuffetEvento[]
  dataInicial?: string
  opcoes: BuffetOpcao[]
  orcamentos: BuffetOrcamento[]
  lancamentos: BuffetLancamento[]
  staff: BuffetStaff[]
  podeExcluir: boolean
  autorNome?: string
  onClose: () => void
  onEvento: (e: BuffetEvento) => void
  onLancamento: (l: BuffetLancamento) => void
  onLancamentoExcluido: (id: string) => void
  onStaff: (s: BuffetStaff) => void
  onStaffExcluido: (id: string) => void
}) {
  const { espacosConfig } = useEspacos()
  const [atual, setAtual] = useState<BuffetEvento | undefined>(evento)
  const [f, setF] = useState<FormEvento>(() => formEvento(evento ?? (dataInicial ? { dataEvento: dataInicial } : undefined)))
  const [locacoes, setLocacoes] = useState<LocacaoNoDia[] | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const set = <K extends keyof FormEvento>(k: K, v: FormEvento[K]) => setF(x => ({ ...x, [k]: v }))

  const ativas = (g: GrupoOpcao, marcados: string[] = []) => opcoes.filter(o => o.grupo === g && (o.ativo || marcados.includes(o.nome)))
  const aprovados = orcamentos.filter(o => o.status === 'aprovado')
  const resumo = useMemo(() => (atual ? resumirEvento(atual.id, lancamentos, staff) : undefined), [atual, lancamentos, staff])

  const espacoReal = f.espacoId && f.espacoId !== OUTRO ? f.espacoId : ''
  const junto = f.formaPagamento === 'junto'
  const totalCli = f.valorTotalCliente ? parseCurrencyBR(f.valorTotalCliente) : undefined
  const aluguel = f.valorAluguel ? parseCurrencyBR(f.valorAluguel) : undefined
  const parteBuffet = junto && totalCli !== undefined ? Math.round((totalCli - (aluguel ?? 0)) * 100) / 100 : undefined
  const errors = { clienteNome: !f.clienteNome.trim(), dataEvento: !f.dataEvento, divisao: junto && parteBuffet !== undefined && parteBuffet < 0 }

  // Locação do espaço no mesmo dia (agenda dos espaços) e outro buffet no mesmo espaço/dia.
  useEffect(() => {
    if (!espacoReal || !f.dataEvento) return
    let vivo = true
    locacoesDoEspacoNoDia(espacoReal, f.dataEvento).then(l => { if (vivo) setLocacoes(l) }).catch(() => { if (vivo) setLocacoes(null) })
    return () => { vivo = false }
  }, [espacoReal, f.dataEvento])
  const outrosBuffets = espacoReal && f.dataEvento
    ? eventos.filter(e => e.id !== atual?.id && e.status !== 'cancelado' && e.espacoId === espacoReal && e.dataEvento === f.dataEvento)
    : []

  function usarOrcamento(id: string) {
    set('orcamentoId', id)
    const o = orcamentos.find(x => x.id === id)
    if (!o) return
    setF(x => ({
      ...x, orcamentoId: id, clienteNome: x.clienteNome || o.clienteNome, tipoEvento: x.tipoEvento || (o.tipoEvento ?? ''),
      dataEvento: x.dataEvento || (o.dataEvento ?? ''),
      ...(!x.espacoId && o.local ? (() => {
        const esp = espacosConfig.find(e => e.nome.toLowerCase() === o.local!.trim().toLowerCase())
        return esp?.id ? { espacoId: esp.id, local: '' } : { espacoId: OUTRO, local: o.local! }
      })() : {}), convidados: x.convidados || (o.convidados ? String(o.convidados) : ''),
      valorContratado: x.valorContratado || moeda(o.valorFinal),
      comidas: x.comidas.length ? x.comidas : o.comidas, bebidas: x.bebidas.length ? x.bebidas : o.bebidas, extras: x.extras.length ? x.extras : o.extras,
    }))
  }

  function alternar(campo: 'comidas' | 'bebidas' | 'extras', nome: string) {
    set(campo, f[campo].includes(nome) ? f[campo].filter(x => x !== nome) : [...f[campo], nome])
  }

  async function salvarDados() {
    setSubmitted(true)
    if (Object.values(errors).some(Boolean)) return
    setSaving(true)
    setErro(null)
    try {
      const input: EventoInput = {
        status: f.status, clienteNome: f.clienteNome.trim(), nomeEvento: f.nomeEvento.trim() || undefined, tipoEvento: f.tipoEvento || undefined,
        dataEvento: f.dataEvento, horaInicio: f.horaInicio || undefined, horaFim: f.horaFim || undefined,
        espacoId: espacoReal || undefined,
        local: espacoReal ? espacosConfig.find(e => e.id === espacoReal)?.nome : (f.local.trim() || undefined), convidados: parseInt(f.convidados, 10) || undefined,
        valorContratado: junto ? parteBuffet : (f.valorContratado ? parseCurrencyBR(f.valorContratado) : undefined),
        formaPagamento: f.formaPagamento, valorTotalCliente: junto ? totalCli : undefined, valorAluguel: junto ? aluguel : undefined, orcamentoId: f.orcamentoId || undefined,
        comidas: f.comidas, bebidas: f.bebidas, extras: f.extras,
        cardapioDetalhe: f.cardapioDetalhe.trim() || undefined, observacoes: f.observacoes.trim() || undefined,
      }
      const salvo = await salvarEventoBuffet(input, atual?.id, autorNome)
      setAtual(salvo)
      onEvento(salvo)
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível salvar o evento.'))
    } finally {
      setSaving(false)
    }
  }

  const checks = (grupo: GrupoOpcao, campo: 'comidas' | 'bebidas' | 'extras') => (
    <div className="flex flex-wrap gap-1.5">
      {ativas(grupo, f[campo]).length === 0 && <p className="text-xs text-app-subtle">Nada cadastrado — cadastre em &quot;Cadastros e tabelas&quot;.</p>}
      {ativas(grupo, f[campo]).map(o => {
        const on = f[campo].includes(o.nome)
        return (
          <button key={o.id} type="button" onClick={() => alternar(campo, o.nome)} title={o.descricao}
            className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${on ? 'border-[#25D366] bg-[#25D366]/15 text-[#128C7E] font-medium' : 'border-app-border2 text-app-muted hover:bg-app-surface2'}`}>
            {on ? '✓ ' : ''}{o.nome}
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 print:hidden" onClick={onClose}>
      <div className="w-full max-w-4xl bg-app-surface rounded-2xl border border-app-border shadow-2xl max-h-[94vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-app-border sticky top-0 bg-app-surface z-10">
          <h2 className="text-sm font-semibold text-app-text">
            {atual ? `Evento do buffet nº ${atual.numero} · ${atual.clienteNome} · ${formatDate(atual.dataEvento)}` : 'Novo evento do buffet'}
          </h2>
          <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-lg text-app-subtle hover:bg-app-surface2"><X className="h-4 w-4" /></button>
        </div>

        <div className="p-6 space-y-6">
          {resumo && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                ['Entradas recebidas', resumo.entradas, 'text-emerald-600'],
                ['Saídas pagas', resumo.saidas, 'text-red-500'],
                ['Staff pago', resumo.staff, 'text-red-500'],
                ['Resultado do evento', resumo.resultado, resumo.resultado >= 0 ? 'text-emerald-600' : 'text-red-500'],
              ].map(([l, v, c]) => (
                <div key={l as string} className="rounded-xl border border-app-border2/60 bg-app-surface2/40 p-2.5">
                  <p className="text-[11px] text-app-subtle">{l}</p>
                  <p className={`text-sm font-bold ${c}`}>{formatCurrency(v as number)}</p>
                </div>
              ))}
              {(resumo.aReceber > 0 || resumo.aPagar > 0 || (atual?.valorContratado !== undefined && Math.abs(atual.valorContratado - resumo.entradas - resumo.aReceber) >= 0.01)) && (
                <p className="col-span-full text-xs text-amber-600">
                  {[
                    resumo.aReceber > 0 && `A receber: ${formatCurrency(resumo.aReceber)}`,
                    resumo.aPagar > 0 && `A pagar: ${formatCurrency(resumo.aPagar)}`,
                    atual?.valorContratado !== undefined && Math.abs(atual.valorContratado - resumo.entradas - resumo.aReceber) >= 0.01
                      && `Valor contratado ${formatCurrency(atual.valorContratado)} ≠ entradas lançadas ${formatCurrency(resumo.entradas + resumo.aReceber)}`,
                  ].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          )}

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-app-subtle">Dados do evento</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {aprovados.length > 0 && (
                <Campo label="Orçamento aprovado (preenche os dados)" className="col-span-2">
                  <select className={`${inputCls} cursor-pointer`} value={f.orcamentoId} onChange={e => usarOrcamento(e.target.value)}>
                    <option value="">— Nenhum —</option>
                    {aprovados.map(o => <option key={o.id} value={o.id}>nº {o.numero} · {o.clienteNome}{o.dataEvento ? ` · ${formatDate(o.dataEvento)}` : ''}</option>)}
                  </select>
                </Campo>
              )}
              <Campo label="Cliente" obrig erro={submitted && errors.clienteNome} className="col-span-2"><input className={inputCls} value={f.clienteNome} onChange={e => set('clienteNome', e.target.value)} /></Campo>
              <Campo label="Nome do evento" className="col-span-2"><input className={inputCls} value={f.nomeEvento} onChange={e => set('nomeEvento', e.target.value)} /></Campo>
              <Campo label="Data" obrig erro={submitted && errors.dataEvento}><input className={inputCls} type="date" value={f.dataEvento} onChange={e => set('dataEvento', e.target.value)} /></Campo>
              <Campo label="Espaço">
                <select className={`${inputCls} cursor-pointer`} value={f.espacoId} onChange={e => { set('espacoId', e.target.value); setLocacoes(null) }}>
                  <option value="">— Selecione —</option>
                  {espacosConfig.filter(e => e.id).map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
                  <option value={OUTRO}>Outro local (endereço)</option>
                </select>
              </Campo>
              <Campo label="Início"><input className={inputCls} type="time" value={f.horaInicio} onChange={e => set('horaInicio', e.target.value)} /></Campo>
              <Campo label="Término"><input className={inputCls} type="time" value={f.horaFim} onChange={e => set('horaFim', e.target.value)} /></Campo>
              {f.espacoId === OUTRO && (
                <Campo label="Endereço do evento" className="col-span-2 sm:col-span-4"><input className={inputCls} placeholder="Rua, número, bairro, cidade" value={f.local} onChange={e => set('local', e.target.value)} /></Campo>
              )}
              {espacoReal && f.dataEvento && (locacoes !== null || outrosBuffets.length > 0) && (
                <div className="col-span-2 sm:col-span-4 space-y-1 text-xs">
                  {locacoes !== null && (locacoes.length === 0
                    ? <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-amber-700">Nenhuma locação agendada neste espaço nesta data — confira com a agenda dos espaços.</p>
                    : <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-700">
                        Locação no espaço neste dia: {locacoes.map(l => `${l.cliente}${l.nomeEvento ? ` — ${l.nomeEvento}` : ''}${l.horaInicio ? ` (${l.horaInicio}${l.horaFim ? `–${l.horaFim}` : ''})` : ''}${l.status !== 'confirmado' ? ' · em negociação' : ''}`).join('; ')}
                      </p>)}
                  {outrosBuffets.length > 0 && (
                    <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-red-600">
                      Já existe buffet neste espaço nesta data: {outrosBuffets.map(e => `nº ${e.numero} · ${e.clienteNome}`).join('; ')}
                    </p>
                  )}
                </div>
              )}
              <Campo label="Tipo de evento">
                <select className={`${inputCls} cursor-pointer`} value={f.tipoEvento} onChange={e => set('tipoEvento', e.target.value)}>
                  <option value="">— Selecione —</option>
                  {ativas('tipo_evento').map(o => <option key={o.id} value={o.nome}>{o.nome}</option>)}
                  {f.tipoEvento && !opcoes.some(o => o.grupo === 'tipo_evento' && o.nome === f.tipoEvento) && <option value={f.tipoEvento}>{f.tipoEvento}</option>}
                </select>
              </Campo>
              <Campo label="Convidados"><input className={inputCls} inputMode="numeric" value={f.convidados} onChange={e => set('convidados', e.target.value.replace(/\D/g, ''))} /></Campo>
              <Campo label="Pagamento do cliente">
                <select className={`${inputCls} cursor-pointer`} value={f.formaPagamento} onChange={e => set('formaPagamento', e.target.value as 'separado' | 'junto')}>
                  <option value="separado">Separado do aluguel</option>
                  <option value="junto">Junto com o aluguel</option>
                </select>
              </Campo>
              {junto ? (
                <>
                  <Campo label="Total pago pelo cliente (R$)"><input className={inputCls} inputMode="decimal" placeholder="0,00" value={f.valorTotalCliente} onChange={e => set('valorTotalCliente', e.target.value)} /></Campo>
                  <Campo label="Aluguel do espaço (R$)"><input className={inputCls} inputMode="decimal" placeholder="0,00" value={f.valorAluguel} onChange={e => set('valorAluguel', e.target.value)} /></Campo>
                  <Campo label="Parte do buffet (R$)" erro={submitted && errors.divisao}>
                    <div className={`${inputCls} bg-app-surface2/40 font-semibold ${parteBuffet !== undefined && parteBuffet < 0 ? 'text-red-500' : ''}`}>{parteBuffet !== undefined ? formatCurrency(parteBuffet) : '—'}</div>
                  </Campo>
                  <p className="col-span-2 sm:col-span-4 -mt-1 text-[11px] text-app-subtle">
                    Total do contrato menos o aluguel fixo = parte do buffet. O aluguel é do espaço e não entra no resultado do buffet. Se o dinheiro cair na conta do espaço, lance no espaço o repasse ao buffet.
                  </p>
                </>
              ) : (
                <Campo label="Valor do buffet (R$)"><input className={inputCls} inputMode="decimal" placeholder="0,00" value={f.valorContratado} onChange={e => set('valorContratado', e.target.value)} /></Campo>
              )}
              <Campo label="Situação">
                <select className={`${inputCls} cursor-pointer`} value={f.status} onChange={e => set('status', e.target.value as StatusEventoBuffet)}>
                  {(Object.keys(STATUS_EVENTO_LABEL) as StatusEventoBuffet[]).map(s => <option key={s} value={s}>{STATUS_EVENTO_LABEL[s]}</option>)}
                </select>
              </Campo>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-app-subtle">Menu servido</h3>
            <div><p className="text-xs text-app-subtle mb-1">Comidas</p>{checks('comida', 'comidas')}</div>
            <div><p className="text-xs text-app-subtle mb-1">Bebidas</p>{checks('bebida', 'bebidas')}</div>
            <div><p className="text-xs text-app-subtle mb-1">Extras e serviços</p>{checks('extra', 'extras')}</div>
            <Campo label="Detalhe do cardápio (o que foi servido, quantidades, opções veganas…)">
              <textarea rows={3} className={`${inputCls} resize-none`} value={f.cardapioDetalhe} onChange={e => set('cardapioDetalhe', e.target.value)} />
            </Campo>
            <Campo label="Observações"><textarea rows={2} className={`${inputCls} resize-none`} value={f.observacoes} onChange={e => set('observacoes', e.target.value)} /></Campo>
            {erro && <p className="text-sm text-red-500">{erro}</p>}
            {submitted && Object.values(errors).some(Boolean) && <p className="text-xs text-red-500">{errors.divisao ? 'O aluguel não pode ser maior que o total do cliente.' : 'Preencha cliente e data.'}</p>}
            <div className="flex justify-end">
              <button onClick={salvarDados} disabled={saving} className="flex items-center gap-1.5 rounded-lg bg-[#25D366] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1fb955] disabled:opacity-60">
                <Save className="h-4 w-4" /> {saving ? 'Salvando…' : atual ? 'Salvar dados e menu' : 'Criar evento'}
              </button>
            </div>
          </section>

          {atual ? (
            <>
              <SecaoLancamentos tipo="entrada" evento={atual} lista={lancamentos.filter(l => l.eventoId === atual.id && l.tipo === 'entrada')}
                podeExcluir={podeExcluir} onSalvo={onLancamento} onExcluido={onLancamentoExcluido} />
              <SecaoLancamentos tipo="saida" evento={atual} lista={lancamentos.filter(l => l.eventoId === atual.id && l.tipo === 'saida')}
                podeExcluir={podeExcluir} onSalvo={onLancamento} onExcluido={onLancamentoExcluido} />
              <AnexosBuffet eventoId={atual.id} nomeEvento={`Buffet nº ${atual.numero} · ${atual.clienteNome}`} podeExcluir={podeExcluir}
                variaveis={variaveisMinuta(atual, espacosConfig.find(e => e.id === atual.espacoId)?.nome)} />
              <SecaoStaff evento={atual} lista={staff.filter(s => s.eventoId === atual.id)} podeExcluir={podeExcluir} onSalvo={onStaff} onExcluido={onStaffExcluido} />
            </>
          ) : (
            <p className="rounded-xl border border-dashed border-app-border2 p-4 text-center text-xs text-app-subtle">Crie o evento para lançar entradas, saídas e staff.</p>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Entradas / Saídas ──────────────────────────────────────────────────────
interface FormLanc { id?: string; data: string; pessoa: string; descricao: string; categoria: string; valor: string; status: 'pago' | 'pendente'; conta: string; observacoes: string; origem?: string }

function SecaoLancamentos({ tipo, evento, lista, podeExcluir, onSalvo, onExcluido }: {
  tipo: TipoLancamento; evento: BuffetEvento; lista: BuffetLancamento[]; podeExcluir: boolean
  onSalvo: (l: BuffetLancamento) => void; onExcluido: (id: string) => void
}) {
  const cats = tipo === 'entrada' ? CATEGORIAS_ENTRADA : CATEGORIAS_SAIDA
  const vazio = (): FormLanc => ({ data: hojeISO(), pessoa: '', descricao: '', categoria: Object.keys(cats)[0], valor: '', status: 'pago', conta: '', observacoes: '' })
  const [form, setForm] = useState<FormLanc | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const total = lista.reduce((s, l) => s + l.valor, 0)
  const titulo = tipo === 'entrada' ? 'Entradas' : 'Saídas (compras e fornecedores)'

  async function salvar() {
    if (!form) return
    const valor = form.valor ? parseCurrencyBR(form.valor) : 0
    if (!form.descricao.trim() || !form.data || !(valor > 0)) { setErro('Preencha data, descrição e valor.'); return }
    setSaving(true); setErro(null)
    try {
      onSalvo(await salvarLancamentoBuffet({
        eventoId: evento.id, tipo, categoria: form.categoria, data: form.data, pessoa: form.pessoa.trim() || undefined,
        descricao: form.descricao.trim(), valor, status: form.status, conta: form.conta.trim() || undefined,
        observacoes: form.observacoes.trim() || undefined, origem: form.origem,
      }, form.id))
      setForm(null)
    } catch (e) { setErro(mensagemDeErro(e, 'Não foi possível salvar.')) } finally { setSaving(false) }
  }

  async function excluir(l: BuffetLancamento) {
    if (!confirm(`Excluir "${l.descricao}" (${formatCurrency(l.valor)})?`)) return
    try { await excluirLancamentoBuffet(l.id); onExcluido(l.id) } catch (e) { setErro(mensagemDeErro(e, 'Não foi possível excluir.')) }
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-app-subtle">{titulo} · {formatCurrency(total)}</h3>
        {!form && <button onClick={() => setForm(vazio())} className="flex items-center gap-1 rounded-md border border-app-border2 px-2 py-1 text-[11px] font-medium text-app-muted hover:bg-app-surface2"><Plus className="h-3 w-3" /> {tipo === 'entrada' ? 'Nova entrada' : 'Nova saída'}</button>}
      </div>
      {lista.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-app-border2/60">
          <table className="w-full text-xs">
            <thead className="bg-app-surface2/60 text-app-subtle">
              <tr><th className="px-2 py-1.5 text-left">Data</th><th className="px-2 py-1.5 text-left">{tipo === 'entrada' ? 'Pagador' : 'Fornecedor'}</th><th className="px-2 py-1.5 text-left">Descrição</th><th className="px-2 py-1.5 text-left">Categoria</th><th className="px-2 py-1.5 text-left">Conta</th><th className="px-2 py-1.5 text-right">Valor</th><th /></tr>
            </thead>
            <tbody>
              {lista.map(l => (
                <tr key={l.id} className="border-t border-app-border2/60">
                  <td className="px-2 py-1.5 whitespace-nowrap">{formatDate(l.data)}</td>
                  <td className="px-2 py-1.5">{l.pessoa ?? '—'}</td>
                  <td className="px-2 py-1.5">{l.descricao}{l.status === 'pendente' && <span className="ml-1 rounded bg-amber-500/15 px-1 text-[10px] text-amber-600">{tipo === 'entrada' ? 'a receber' : 'a pagar'}</span>}</td>
                  <td className="px-2 py-1.5">{cats[l.categoria] ?? l.categoria}</td>
                  <td className="px-2 py-1.5">{l.conta ?? '—'}</td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">{formatCurrency(l.valor)}</td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">
                    <button title="Editar" onClick={() => setForm({ id: l.id, data: l.data, pessoa: l.pessoa ?? '', descricao: l.descricao, categoria: l.categoria, valor: moeda(l.valor), status: l.status, conta: l.conta ?? '', observacoes: l.observacoes ?? '', origem: l.origem })} className="p-1 text-app-subtle hover:text-app-text"><Pencil className="h-3 w-3" /></button>
                    {podeExcluir && <button title="Excluir" onClick={() => excluir(l)} className="p-1 text-app-subtle hover:text-red-500"><Trash2 className="h-3 w-3" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-app-border2/60 bg-app-surface2/40 p-3">
          <Campo label="Data"><input className={inputCls} type="date" value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} /></Campo>
          <Campo label={tipo === 'entrada' ? 'Pagador' : 'Fornecedor'}><input className={inputCls} value={form.pessoa} onChange={e => setForm({ ...form, pessoa: e.target.value })} /></Campo>
          <Campo label="Descrição" className="col-span-2"><input className={inputCls} value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} /></Campo>
          <Campo label="Categoria">
            <select className={`${inputCls} cursor-pointer`} value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })}>
              {Object.entries(cats).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Campo>
          <Campo label="Valor (R$)"><input className={inputCls} inputMode="decimal" placeholder="0,00" value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} /></Campo>
          <Campo label="Situação">
            <select className={`${inputCls} cursor-pointer`} value={form.status} onChange={e => setForm({ ...form, status: e.target.value as 'pago' | 'pendente' })}>
              <option value="pago">{tipo === 'entrada' ? 'Recebido' : 'Pago'}</option>
              <option value="pendente">{tipo === 'entrada' ? 'A receber' : 'A pagar'}</option>
            </select>
          </Campo>
          <Campo label="Conta (onde caiu/saiu)"><input className={inputCls} placeholder="ex.: Nubank Usine" value={form.conta} onChange={e => setForm({ ...form, conta: e.target.value })} /></Campo>
          <Campo label="Observações" className="col-span-2 sm:col-span-4"><input className={inputCls} value={form.observacoes} onChange={e => setForm({ ...form, observacoes: e.target.value })} /></Campo>
          {erro && <p className="col-span-full text-xs text-red-500">{erro}</p>}
          <div className="col-span-full flex justify-end gap-2">
            <button onClick={() => { setForm(null); setErro(null) }} className="rounded-lg border border-app-border2 px-3 py-1.5 text-xs text-app-muted">Cancelar</button>
            <button onClick={salvar} disabled={saving} className="rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">{saving ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </div>
      )}
    </section>
  )
}

// ── Staff ──────────────────────────────────────────────────────────────────
interface FormStaff { id?: string; nome: string; funcao: string; valor: string; pago: boolean; dataPagamento: string; conta: string; observacoes: string; origem?: string }

function SecaoStaff({ evento, lista, podeExcluir, onSalvo, onExcluido }: {
  evento: BuffetEvento; lista: BuffetStaff[]; podeExcluir: boolean; onSalvo: (s: BuffetStaff) => void; onExcluido: (id: string) => void
}) {
  const vazio = (): FormStaff => ({ nome: '', funcao: '', valor: '', pago: false, dataPagamento: '', conta: '', observacoes: '' })
  const [form, setForm] = useState<FormStaff | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const total = lista.reduce((s, x) => s + x.valor, 0)

  async function salvar() {
    if (!form) return
    if (!form.nome.trim()) { setErro('Preencha o nome.'); return }
    setSaving(true); setErro(null)
    try {
      onSalvo(await salvarStaffBuffet({
        eventoId: evento.id, nome: form.nome.trim(), funcao: form.funcao.trim() || undefined, valor: form.valor ? parseCurrencyBR(form.valor) : 0,
        pago: form.pago, dataPagamento: form.pago ? (form.dataPagamento || hojeISO()) : undefined, conta: form.conta.trim() || undefined,
        observacoes: form.observacoes.trim() || undefined, origem: form.origem,
      }, form.id))
      setForm(null)
    } catch (e) { setErro(mensagemDeErro(e, 'Não foi possível salvar.')) } finally { setSaving(false) }
  }

  async function excluir(s: BuffetStaff) {
    if (!confirm(`Tirar ${s.nome} do staff deste evento?`)) return
    try { await excluirStaffBuffet(s.id); onExcluido(s.id) } catch (e) { setErro(mensagemDeErro(e, 'Não foi possível excluir.')) }
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-app-subtle">Staff · {lista.length} {lista.length === 1 ? 'pessoa' : 'pessoas'} · {formatCurrency(total)}</h3>
        {!form && <button onClick={() => setForm(vazio())} className="flex items-center gap-1 rounded-md border border-app-border2 px-2 py-1 text-[11px] font-medium text-app-muted hover:bg-app-surface2"><Plus className="h-3 w-3" /> Adicionar pessoa</button>}
      </div>
      {lista.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-app-border2/60">
          <table className="w-full text-xs">
            <thead className="bg-app-surface2/60 text-app-subtle">
              <tr><th className="px-2 py-1.5 text-left">Nome</th><th className="px-2 py-1.5 text-left">Função</th><th className="px-2 py-1.5 text-left">Pagamento</th><th className="px-2 py-1.5 text-left">Conta</th><th className="px-2 py-1.5 text-right">Valor</th><th /></tr>
            </thead>
            <tbody>
              {lista.map(s => (
                <tr key={s.id} className="border-t border-app-border2/60">
                  <td className="px-2 py-1.5">{s.nome}</td>
                  <td className="px-2 py-1.5">{s.funcao ?? '—'}</td>
                  <td className="px-2 py-1.5">{s.pago ? `Pago${s.dataPagamento ? ` em ${formatDate(s.dataPagamento)}` : ''}` : <span className="text-amber-600">A pagar</span>}</td>
                  <td className="px-2 py-1.5">{s.conta ?? '—'}</td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">{formatCurrency(s.valor)}</td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">
                    <button title="Editar" onClick={() => setForm({ id: s.id, nome: s.nome, funcao: s.funcao ?? '', valor: moeda(s.valor), pago: s.pago, dataPagamento: s.dataPagamento ?? '', conta: s.conta ?? '', observacoes: s.observacoes ?? '', origem: s.origem })} className="p-1 text-app-subtle hover:text-app-text"><Pencil className="h-3 w-3" /></button>
                    {podeExcluir && <button title="Excluir" onClick={() => excluir(s)} className="p-1 text-app-subtle hover:text-red-500"><Trash2 className="h-3 w-3" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-app-border2/60 bg-app-surface2/40 p-3">
          <Campo label="Nome"><input className={inputCls} value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} /></Campo>
          <Campo label="Função">
            <input className={inputCls} list="buffet-funcoes" value={form.funcao} onChange={e => setForm({ ...form, funcao: e.target.value })} />
            <datalist id="buffet-funcoes">{FUNCOES_STAFF.map(n => <option key={n} value={n} />)}</datalist>
          </Campo>
          <Campo label="Valor (R$)"><input className={inputCls} inputMode="decimal" placeholder="0,00" value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} /></Campo>
          <Campo label="Conta (de onde saiu)"><input className={inputCls} placeholder="ex.: Nubank Usine" value={form.conta} onChange={e => setForm({ ...form, conta: e.target.value })} /></Campo>
          <label className="flex items-center gap-2 text-xs text-app-muted"><input type="checkbox" checked={form.pago} onChange={e => setForm({ ...form, pago: e.target.checked })} /> Já foi pago</label>
          {form.pago && <Campo label="Data do pagamento"><input className={inputCls} type="date" value={form.dataPagamento} onChange={e => setForm({ ...form, dataPagamento: e.target.value })} /></Campo>}
          <Campo label="Observações (PIX, horas…)" className="col-span-2"><input className={inputCls} value={form.observacoes} onChange={e => setForm({ ...form, observacoes: e.target.value })} /></Campo>
          {erro && <p className="col-span-full text-xs text-red-500">{erro}</p>}
          <div className="col-span-full flex justify-end gap-2">
            <button onClick={() => { setForm(null); setErro(null) }} className="rounded-lg border border-app-border2 px-3 py-1.5 text-xs text-app-muted">Cancelar</button>
            <button onClick={salvar} disabled={saving} className="rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">{saving ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </div>
      )}
    </section>
  )
}
