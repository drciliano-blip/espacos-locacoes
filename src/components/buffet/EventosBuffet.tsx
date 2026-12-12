'use client'

// Aba "Eventos" do Buffet EL: lista dos eventos do mês com entradas, saídas,
// staff e resultado de cada um, mais o total do mês (fechamento do buffet,
// sem divisão entre sócios enquanto as cotas não estão definidas).

import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, List, Plus, Search } from 'lucide-react'
import { useEspacos } from '@/contexts/EspacosContext'
import { formatCurrency, formatDate, hojeISO, mensagemDeErro } from '@/lib/utils'
import type { BuffetOpcao, BuffetOrcamento } from '@/lib/buffet'
import {
  STATUS_EVENTO_CLASS, STATUS_EVENTO_LABEL, carregarEventosBuffet, resumirEvento,
  type BuffetEvento, type BuffetLancamento, type BuffetStaff,
} from '@/lib/buffet-eventos'
import EventoBuffetModal from './EventoBuffetModal'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export default function EventosBuffet({ opcoes, orcamentos, podeExcluir, autorNome }: {
  opcoes: BuffetOpcao[]; orcamentos: BuffetOrcamento[]; podeExcluir: boolean; autorNome?: string
}) {
  const [eventos, setEventos] = useState<BuffetEvento[]>([])
  const [lancamentos, setLancamentos] = useState<BuffetLancamento[]>([])
  const [staff, setStaff] = useState<BuffetStaff[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [mes, setMes] = useState(hojeISO().slice(0, 7))
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<BuffetEvento | 'novo' | null>(null)
  const [dataNovo, setDataNovo] = useState<string | undefined>()
  const [visao, setVisao] = useState<'lista' | 'agenda'>('lista')
  const [espacoFiltro, setEspacoFiltro] = useState('')
  const { espacosConfig } = useEspacos()
  const espacoDe = (e: BuffetEvento) => espacosConfig.find(x => x.id && x.id === e.espacoId)

  useEffect(() => {
    let vivo = true
    carregarEventosBuffet()
      .then(d => { if (vivo) { setEventos(d.eventos); setLancamentos(d.lancamentos); setStaff(d.staff) } })
      .catch(e => { if (vivo) setErro(mensagemDeErro(e, 'Não foi possível carregar os eventos do buffet.')) })
      .finally(() => { if (vivo) setLoading(false) })
    return () => { vivo = false }
  }, [])

  const doMes = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return eventos
      .filter(e => (!mes || e.dataEvento.startsWith(mes))
        && (!espacoFiltro || (espacoFiltro === 'outro' ? !e.espacoId : e.espacoId === espacoFiltro)) && (!q || [e.clienteNome, e.nomeEvento, e.local, String(e.numero)].some(v => v?.toLowerCase().includes(q))))
      .sort((a, b) => a.dataEvento.localeCompare(b.dataEvento))
  }, [eventos, mes, busca, espacoFiltro])

  const totalMes = useMemo(() => {
    const r = doMes.filter(e => e.status !== 'cancelado').map(e => resumirEvento(e.id, lancamentos, staff))
    const s = (k: 'entradas' | 'saidas' | 'staff' | 'resultado' | 'aReceber' | 'aPagar') => r.reduce((t, x) => t + x[k], 0)
    return { entradas: s('entradas'), saidas: s('saidas'), staff: s('staff'), resultado: s('resultado'), aReceber: s('aReceber'), aPagar: s('aPagar') }
  }, [doMes, lancamentos, staff])

  const upsert = <T extends { id: string }>(setter: React.Dispatch<React.SetStateAction<T[]>>) => (x: T) =>
    setter(prev => (prev.some(p => p.id === x.id) ? prev.map(p => (p.id === x.id ? x : p)) : [...prev, x]))
  const remover = <T extends { id: string }>(setter: React.Dispatch<React.SetStateAction<T[]>>) => (id: string) => setter(prev => prev.filter(p => p.id !== id))

  const [ano, m] = mes ? mes.split('-').map(Number) : [0, 0]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input type="month" value={mes} onChange={e => setMes(e.target.value)} className="rounded-lg border border-app-border2 bg-app-surface px-2.5 py-1.5 text-sm text-app-text focus:outline-none" />
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-app-subtle" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cliente, evento, local ou nº"
            className="w-full rounded-lg border border-app-border2 bg-app-surface px-8 py-1.5 text-sm text-app-text focus:outline-none" />
        </div>
        <select value={espacoFiltro} onChange={e => setEspacoFiltro(e.target.value)} className="rounded-lg border border-app-border2 bg-app-surface px-2.5 py-1.5 text-sm text-app-text focus:outline-none cursor-pointer">
          <option value="">Todos os espaços</option>
          {espacosConfig.filter(e => e.id).map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
          <option value="outro">Outros locais</option>
        </select>
        <div className="flex rounded-lg border border-app-border2 overflow-hidden">
          {([['lista', List, 'Lista'], ['agenda', CalendarDays, 'Agenda']] as const).map(([v, Icon, l]) => (
            <button key={v} onClick={() => { setVisao(v); if (v === 'agenda' && !mes) setMes(hojeISO().slice(0, 7)) }}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-sm ${visao === v ? 'bg-app-surface2 text-app-text font-medium' : 'text-app-subtle hover:bg-app-surface2/60'}`}>
              <Icon className="h-4 w-4" /> {l}
            </button>
          ))}
        </div>
        <button onClick={() => { setDataNovo(undefined); setAberto('novo') }} className="flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1fb955]">
          <Plus className="h-4 w-4" /> Novo evento
        </button>
      </div>

      {erro && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600">{erro}</p>}
      {loading && <p className="text-sm text-app-subtle">Carregando…</p>}

      {!loading && (
        <>
          <div className="rounded-xl border border-app-border2/60 bg-app-surface p-3 space-y-2">
            <p className="text-xs font-semibold text-app-text">Buffet em {mes ? `${MESES[m - 1]}/${ano}` : 'todos os meses'} · {doMes.filter(e => e.status !== 'cancelado').length} evento(s)</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {[
                ['Entradas recebidas', totalMes.entradas, 'text-emerald-600'],
                ['Saídas pagas', totalMes.saidas, 'text-red-500'],
                ['Staff pago', totalMes.staff, 'text-red-500'],
                ['Resultado do buffet', totalMes.resultado, totalMes.resultado >= 0 ? 'text-emerald-600' : 'text-red-500'],
              ].map(([l, v, c]) => (
                <div key={l as string} className="rounded-lg bg-app-surface2/50 p-2.5">
                  <p className="text-[11px] text-app-subtle">{l}</p>
                  <p className={`text-sm font-bold ${c}`}>{formatCurrency(v as number)}</p>
                </div>
              ))}
            </div>
            {(totalMes.aReceber > 0 || totalMes.aPagar > 0) && (
              <p className="text-xs text-amber-600">
                {[totalMes.aReceber > 0 && `A receber: ${formatCurrency(totalMes.aReceber)}`, totalMes.aPagar > 0 && `A pagar: ${formatCurrency(totalMes.aPagar)}`].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          {visao === 'agenda' && mes ? (
            <AgendaMes mes={mes} eventos={doMes} corDe={e => espacoDe(e)?.dotClass ?? 'bg-gray-400'}
              onAbrir={setAberto} onNovo={d => { setDataNovo(d); setAberto('novo') }} />
          ) : doMes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-app-border2 p-8 text-center text-sm text-app-subtle">
              Nenhum evento do buffet neste mês. Clique em &quot;Novo evento&quot; para lançar.
            </p>
          ) : (
            <div className="space-y-2">
              {doMes.map(e => {
                const r = resumirEvento(e.id, lancamentos, staff)
                const qtdStaff = staff.filter(s => s.eventoId === e.id).length
                const menu = [...e.comidas, ...e.bebidas].slice(0, 4)
                return (
                  <button key={e.id} onClick={() => setAberto(e)} className="w-full text-left rounded-xl border border-app-border2/60 bg-app-surface p-3 hover:bg-app-surface2/40 transition-colors">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-app-text">
                          <span className="text-app-subtle font-normal">{formatDate(e.dataEvento)} · </span>{e.clienteNome}{e.nomeEvento ? ` — ${e.nomeEvento}` : ''}
                          <span className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_EVENTO_CLASS[e.status]}`}>{STATUS_EVENTO_LABEL[e.status]}</span>
                        </p>
                        <p className="text-xs text-app-muted mt-0.5">
                          {[espacoDe(e)?.nome ?? e.local, (e.horaInicio && `${e.horaInicio}${e.horaFim ? `–${e.horaFim}` : ''}`), e.convidados && `${e.convidados} convidados`, `staff: ${qtdStaff}`, menu.length && `menu: ${menu.join(', ')}${e.comidas.length + e.bebidas.length > 4 ? '…' : ''}`].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <p className={`text-base font-bold ${r.resultado >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{formatCurrency(r.resultado)}</p>
                        <p className="text-app-subtle">entradas {formatCurrency(r.entradas)} · saídas {formatCurrency(r.saidas)} · staff {formatCurrency(r.staff)}</p>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}

      {aberto && (
        <EventoBuffetModal
          evento={aberto === 'novo' ? undefined : aberto}
          eventos={eventos} dataInicial={aberto === 'novo' ? dataNovo : undefined}
          opcoes={opcoes} orcamentos={orcamentos} lancamentos={lancamentos} staff={staff}
          podeExcluir={podeExcluir} autorNome={autorNome}
          onClose={() => setAberto(null)}
          onEvento={upsert(setEventos)}
          onLancamento={upsert(setLancamentos)} onLancamentoExcluido={remover(setLancamentos)}
          onStaff={upsert(setStaff)} onStaffExcluido={remover(setStaff)}
        />
      )}
    </div>
  )
}

// Calendário do mês: cada evento com a cor do espaço; clique no dia vazio cria
// um evento já com a data.
function AgendaMes({ mes, eventos, corDe, onAbrir, onNovo }: {
  mes: string; eventos: BuffetEvento[]; corDe: (e: BuffetEvento) => string
  onAbrir: (e: BuffetEvento) => void; onNovo: (data: string) => void
}) {
  const [ano, m] = mes.split('-').map(Number)
  const primeiro = new Date(ano, m - 1, 1).getDay()
  const dias = new Date(ano, m, 0).getDate()
  const celulas: (number | null)[] = [...Array(primeiro).fill(null), ...Array.from({ length: dias }, (_, i) => i + 1)]
  while (celulas.length % 7) celulas.push(null)
  const hoje = hojeISO()
  return (
    <div className="rounded-xl border border-app-border2/60 bg-app-surface overflow-hidden">
      <div className="grid grid-cols-7 border-b border-app-border2/60 text-center text-[11px] font-semibold uppercase text-app-subtle">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(d => <div key={d} className="py-1.5">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {celulas.map((d, i) => {
          if (d === null) return <div key={i} className="min-h-[92px] border-b border-r border-app-border2/40 bg-app-surface2/30" />
          const data = `${mes}-${String(d).padStart(2, '0')}`
          const doDia = eventos.filter(e => e.dataEvento === data)
          return (
            <div key={i} onClick={() => onNovo(data)} title="Clique para lançar um evento nesta data"
              className="min-h-[92px] border-b border-r border-app-border2/40 p-1 cursor-pointer hover:bg-app-surface2/40">
              <p className={`text-[11px] mb-0.5 ${data === hoje ? 'font-bold text-[#128C7E]' : 'text-app-subtle'}`}>{d}</p>
              <div className="space-y-0.5">
                {doDia.map(e => (
                  <button key={e.id} onClick={ev => { ev.stopPropagation(); onAbrir(e) }}
                    className={`w-full flex items-center gap-1 rounded px-1 py-0.5 text-left text-[11px] hover:bg-app-surface2 ${e.status === 'cancelado' ? 'line-through opacity-50' : ''}`}>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${corDe(e)}`} />
                    <span className="truncate text-app-text">{e.horaInicio ? `${e.horaInicio} ` : ''}{e.clienteNome}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
