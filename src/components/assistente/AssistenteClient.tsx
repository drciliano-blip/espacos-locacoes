'use client'

// Aba ASSISTENTE DE IA — um chat simples, como um app de conversa: a pessoa
// escreve ou fala, o assistente entende, faz a tarefa (por cartão para
// confirmar) e pergunta o que faltar. "Conversas" guarda os orçamentos de cada
// cliente (cada um é um chat, ver AtendimentoView.tsx); o resumo do dia fica no
// Dashboard.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Plus, Search, Loader2, ArrowLeft, MessagesSquare, X } from 'lucide-react'
import { formatCurrency, mensagemDeErro } from '@/lib/utils'
import { useCurrentUser } from '@/contexts/UserContext'
import { nomeDoUsuarioAtual } from '@/lib/buffet'
import { tabelaPorSlug } from '@/lib/assistente/tabelas-espacos'
import { br, novoNumero } from '@/lib/assistente/orcamento'
import {
  STATUS_ATENDIMENTO, carregarAtendimento, criarAtendimento, excluirAtendimento, listarAtendimentos, novaMensagem, salvarAtendimento, tabelaAusente,
  type Atendimento, type AtendimentoResumo,
} from '@/lib/assistente/atendimentos'
import AtendimentoView from './AtendimentoView'
import ConsultaChat from './ConsultaChat'
import { EVENTO_PEDIR } from '@/lib/assistente/pedir'

const inputCls = 'w-full rounded-lg border border-app-border2 bg-app-surface2 px-2.5 py-1.5 text-sm text-app-text focus:outline-none'

function quando(iso: string) {
  const d = new Date(iso)
  const hoje = new Date()
  return d.toDateString() === hoje.toDateString()
    ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

export default function AssistenteClient() {
  const { role } = useCurrentUser()
  // Vindo do botão do assistente: ?atendimento=<id>&montar=1 abre o atendimento e já pede o orçamento.
  const searchParams = useSearchParams()
  const idDoLink = searchParams.get('atendimento')
  const [montarAoAbrir, setMontarAoAbrir] = useState(searchParams.get('montar') === '1')
  // Atendimentos (chat por cliente) são de admin e operacional; o financeiro usa só as Consultas.
  const temAtendimentos = role === 'admin' || role === 'operacional'
  const [verConversas, setVerConversas] = useState(false)
  const [reiniciar, setReiniciar] = useState(0)
  const [lista, setLista] = useState<AtendimentoResumo[]>([])
  const [carregando, setCarregando] = useState(true)
  const [semTabela, setSemTabela] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [autor, setAutor] = useState<string | undefined>()
  const [aberto, setAberto] = useState<Atendimento | null>(null)
  const [abrindo, setAbrindo] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [pedido, setPedido] = useState<string | undefined>()

  // Recomendação do resumo ("Pedir ao assistente"): vai para Consultas e manda a frase.
  useEffect(() => {
    const ouvir = (e: Event) => { const t = (e as CustomEvent<string>).detail; if (t) { setAberto(null); setVerConversas(false); setPedido(t) } }
    window.addEventListener(EVENTO_PEDIR, ouvir)
    return () => window.removeEventListener(EVENTO_PEDIR, ouvir)
  }, [])

  useEffect(() => {
    let vivo = true
    nomeDoUsuarioAtual().then(n => { if (vivo) setAutor(n) }).catch(() => {})
    if (idDoLink) carregarAtendimento(idDoLink).then(a => { if (vivo) setAberto(a) }).catch(e => { if (vivo) setErro(mensagemDeErro(e, 'Não foi possível abrir o atendimento.')) })
    if (!temAtendimentos) { queueMicrotask(() => { if (vivo) setCarregando(false) }); return () => { vivo = false } }
    listarAtendimentos()
      .then(l => { if (vivo) setLista(l) })
      .catch(e => { if (!vivo) return; if (tabelaAusente(e)) setSemTabela(true); else setErro(mensagemDeErro(e, 'Não foi possível carregar os atendimentos.')) })
      .finally(() => { if (vivo) setCarregando(false) })
    return () => { vivo = false }
  }, [temAtendimentos, idDoLink])

  async function abrir(id: string) {
    setAbrindo(id); setErro(null)
    try { setAberto(await carregarAtendimento(id)); setVerConversas(false) }
    catch (e) { setErro(mensagemDeErro(e, 'Não foi possível abrir o atendimento.')) }
    finally { setAbrindo(null) }
  }

  async function novo() {
    setAbrindo('novo'); setErro(null)
    try {
      const criado = await criarAtendimento(novoNumero(), autor)
      // Todo atendimento começa com a mensagem padrão (as 5 perguntas), pronta para copiar.
      const mensagens = [
        novaMensagem('assistente', 'Para quem é o orçamento? Cole a mensagem do cliente ou me diga nome, data, número de pessoas e espaço. Eu monto o orçamento e preparo a resposta.'),
      ]
      await salvarAtendimento(criado.id, { mensagens }, autor)
      const a = { ...criado, mensagens }
      setLista(l => [a, ...l])
      setAberto(a); setVerConversas(false)
    } catch (e) {
      if (tabelaAusente(e)) setSemTabela(true)
      else setErro(mensagemDeErro(e, 'Não foi possível criar o atendimento.'))
    } finally {
      setAbrindo(null)
    }
  }

  const atualizado = useCallback((p: Partial<AtendimentoResumo> & { id: string }) => {
    setLista(l => [...l.map(a => (a.id === p.id ? { ...a, ...p } : a))].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
  }, [])

  async function excluir(id: string) {
    try {
      await excluirAtendimento(id)
      setLista(l => l.filter(a => a.id !== id))
      setAberto(null)
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível excluir.'))
    }
  }

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return lista.filter(a => !q || a.titulo.toLowerCase().includes(q) || a.numero.toLowerCase().includes(q))
  }, [lista, busca])

  const botao = 'inline-flex items-center gap-1.5 rounded-lg border border-app-border2 bg-app-surface px-3 py-1.5 text-sm text-app-text disabled:opacity-50'

  return (
    // Ocupa a altura da tela: o chat rola por dentro e a caixa de mensagem fica embaixo.
    <div className="mx-auto flex h-[calc(100dvh-7.5rem)] max-w-3xl flex-col gap-2 sm:h-[calc(100dvh-9rem)]">
      {/* Barra do topo: uma linha só. */}
      <div className="print:hidden flex items-center justify-between gap-2">
        {aberto ? (
          <button type="button" onClick={() => setAberto(null)} className={botao}><ArrowLeft className="h-4 w-4" /> Voltar</button>
        ) : temAtendimentos && !semTabela ? (
          <button type="button" onClick={() => setVerConversas(v => !v)} className={botao}>
            {verConversas ? <X className="h-4 w-4" /> : <MessagesSquare className="h-4 w-4" />} {verConversas ? 'Fechar' : 'Conversas'}
          </button>
        ) : <span />}
        <p className="text-sm font-semibold text-app-text">Assistente</p>
        <button type="button" disabled={abrindo === 'novo'} onClick={() => { setAberto(null); setVerConversas(false); setReiniciar(n => n + 1) }} className={botao}>
          <Plus className="h-4 w-4" /> Nova
        </button>
      </div>

      {erro && <div className="print:hidden rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600">{erro}</div>}

      <div className="min-h-0 flex-1">
        {aberto ? (
          <div className="h-full overflow-y-auto">
            <AtendimentoView
              key={aberto.id}
              atendimento={aberto}
              mensagemInicial={montarAoAbrir && aberto.id === idDoLink ? 'Monte o orçamento com esses dados. Se faltar algo do questionário, prepare a mensagem pedindo ao cliente.' : undefined}
              onMensagemInicialEnviada={() => setMontarAoAbrir(false)}
              autor={autor}
              podeExcluir={role === 'admin'}
              onAtualizado={atualizado}
              onExcluir={() => excluir(aberto.id)}
            />
          </div>
        ) : verConversas ? (
          // Conversas salvas: os orçamentos de cada cliente.
          <div className="print:hidden flex h-full flex-col gap-2 rounded-2xl border border-app-border bg-app-surface p-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-app-muted" />
                <input className={`${inputCls} pl-8`} placeholder="Buscar cliente" value={busca} onChange={e => setBusca(e.target.value)} />
              </div>
              <button type="button" onClick={novo} disabled={abrindo === 'novo'} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#072A43] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                {abrindo === 'novo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Orçamento
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
              {carregando && <p className="py-4 text-center text-sm text-app-muted"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></p>}
              {!carregando && visiveis.length === 0 && <p className="py-4 text-center text-sm text-app-muted">Nenhuma conversa ainda.</p>}
              {visiveis.map(a => {
                const esp = tabelaPorSlug(a.espacoSlug)
                const total = (a.totalLocacao ?? 0) + (a.totalServicos ?? 0)
                return (
                  <button key={a.id} type="button" onClick={() => abrir(a.id)} className="w-full rounded-lg border border-app-border2 p-2.5 text-left text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-app-text">{a.titulo}</span>
                      <span className="shrink-0 text-[11px] text-app-muted">{abrindo === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : quando(a.updatedAt)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-app-muted">
                      {[esp?.nome, a.dataEvento ? br(a.dataEvento) : null, total > 0 ? formatCurrency(total) : null].filter(Boolean).join(' · ') || 'Orçamento novo'}
                      {' · '}{STATUS_ATENDIMENTO[a.status].label}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          <ConsultaChat role={role} autor={autor} pedido={pedido} onPedidoUsado={() => setPedido(undefined)}
            limpo reiniciar={reiniciar} onNovoOrcamento={temAtendimentos && !semTabela ? novo : undefined} />
        )}
      </div>
    </div>
  )
}
