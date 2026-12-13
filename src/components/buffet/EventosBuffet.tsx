'use client'

// Aba "Eventos" do Buffet EL: lista dos eventos do mês com entradas, saídas,
// staff e resultado de cada um, mais o total do mês (fechamento do buffet,
// sem divisão entre sócios enquanto as cotas não estão definidas).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import CalendarView from '@/components/agenda/CalendarView'
import type { Evento } from '@/types'
import { useEspacos } from '@/contexts/EspacosContext'
import { formatCurrency, formatDate, hojeISO, mensagemDeErro } from '@/lib/utils'
import type { BuffetOpcao, BuffetOrcamento } from '@/lib/buffet'
import {
  STATUS_EVENTO_CLASS, STATUS_EVENTO_LABEL, carregarEventosBuffet, resumirEvento,
  type BuffetEvento, type BuffetLancamento, type BuffetStaff,
} from '@/lib/buffet-eventos'
import EventoBuffetModal from './EventoBuffetModal'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export default function EventosBuffet({ opcoes, orcamentos, podeExcluir, autorNome, modo = 'lista' }: {
  opcoes: BuffetOpcao[]; orcamentos: BuffetOrcamento[]; podeExcluir: boolean; autorNome?: string; modo?: 'lista' | 'agenda'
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
  const visao = modo
  const [diaSel, setDiaSel] = useState<Date | null>(null)
  const [espacoFiltro, setEspacoFiltro] = useState('')
  const { espacosConfig } = useEspacos()
  const espacoDe = (e: BuffetEvento) => espacosConfig.find(x => x.id && x.id === e.espacoId)
  const nomeEspaco = useCallback((e: BuffetEvento) => espacosConfig.find(x => x.id && x.id === e.espacoId)?.nome ?? (e.local ? 'Outro local' : 'Sem espaço'), [espacosConfig])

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
        {visao === 'lista' && <input type="month" value={mes} onChange={e => setMes(e.target.value)} className="rounded-lg border border-app-border2 bg-app-surface px-2.5 py-1.5 text-sm text-app-text focus:outline-none" />}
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
        <button onClick={() => { setDataNovo(undefined); setAberto('novo') }} className="flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1fb955]">
          <Plus className="h-4 w-4" /> Novo evento
        </button>
      </div>

      {erro && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600">{erro}</p>}
      {loading && <p className="text-sm text-app-subtle">Carregando…</p>}

      {!loading && visao === 'agenda' && (
        <AgendaBuffet eventos={doMes} todos={eventos} diaSel={diaSel} onDia={setDiaSel} onMes={setMes}
          nomeEspaco={nomeEspaco}
          onAbrir={setAberto} onNovo={d => { setDataNovo(d); setAberto('novo') }} />
      )}

      {!loading && visao === 'lista' && (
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

          {doMes.length === 0 ? (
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


const isoDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Agenda do buffet no mesmo formato da Agenda dos espaços: calendário com
// etiquetas na cor do espaço e, ao lado, os eventos do dia (ou do mês).
function AgendaBuffet({ eventos, todos, diaSel, onDia, onMes, nomeEspaco, onAbrir, onNovo }: {
  eventos: BuffetEvento[]; todos: BuffetEvento[]; diaSel: Date | null; onDia: (d: Date | null) => void; onMes: (mes: string) => void
  nomeEspaco: (e: BuffetEvento) => string; onAbrir: (e: BuffetEvento) => void; onNovo: (data: string) => void
}) {
  // O calendário navega sozinho; aqui só se filtra por espaço/busca (o mês vem dele).
  const mesExibido = useCallback((m: Date) => onMes(isoDe(m).slice(0, 7)), [onMes])
  const comoEvento = useMemo(() => todos.map(e => ({
    id: e.id, cliente: e.nomeEvento ? `${e.clienteNome} — ${e.nomeEvento}` : e.clienteNome, espaco: nomeEspaco(e), data: e.dataEvento,
    horaInicio: e.horaInicio ?? '', horaFim: e.horaFim ?? '', tipo: e.tipoEvento ?? '', status: e.status === 'cancelado' ? 'cancelado' : 'confirmado', valor: 0,
  }) as unknown as Evento), [todos, nomeEspaco])
  const idsFiltrados = new Set(eventos.map(e => e.id))
  const visiveis = comoEvento.filter(e => idsFiltrados.has(e.id))
  const dia = diaSel ? isoDe(diaSel) : null
  const lista = (dia ? todos.filter(e => e.dataEvento === dia && idsFiltrados.has(e.id)) : eventos).slice().sort((a, b) => (a.dataEvento + (a.horaInicio ?? '')).localeCompare(b.dataEvento + (b.horaInicio ?? '')))
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-4 items-start">
      <CalendarView eventos={visiveis} selectedDate={diaSel} onDaySelect={onDia} onMonthChange={mesExibido} />
      <div className="rounded-xl border border-app-border bg-app-surface p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-app-text">{dia ? formatDate(dia) : 'Eventos do mês'} <span className="text-app-subtle font-normal">({lista.length})</span></h3>
          {dia && (
            <button onClick={() => onNovo(dia)} className="flex items-center gap-1 rounded-lg bg-[#25D366] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1fb955]">
              <Plus className="h-3.5 w-3.5" /> Novo nesta data
            </button>
          )}
        </div>
        {lista.length === 0 ? (
          <p className="text-xs text-app-subtle">{dia ? 'Nenhum buffet neste dia.' : 'Nenhum buffet neste mês.'}</p>
        ) : (
          <div className="space-y-1.5">
            {lista.map(e => (
              <button key={e.id} onClick={() => onAbrir(e)} className="w-full text-left rounded-lg border border-app-border2/60 p-2.5 hover:bg-app-surface2/40">
                <p className="text-xs font-semibold text-app-text truncate">
                  {!dia && <span className="text-app-subtle font-normal">{formatDate(e.dataEvento)} · </span>}{e.clienteNome}{e.nomeEvento ? ` — ${e.nomeEvento}` : ''}
                </p>
                <p className="text-[11px] text-app-muted mt-0.5">
                  {[nomeEspaco(e), e.horaInicio && `${e.horaInicio}${e.horaFim ? `–${e.horaFim}` : ''}`, e.convidados && `${e.convidados} convidados`, e.tipoEvento].filter(Boolean).join(' · ')}
                </p>
                <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_EVENTO_CLASS[e.status]}`}>{STATUS_EVENTO_LABEL[e.status]}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
