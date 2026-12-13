'use client'

// Documentos do evento do buffet — minuta, orçamento, contrato assinado,
// comprovantes. Ficam em files (module='buffet', entity_id = id do evento),
// separados dos documentos da locação do espaço.

import { useEffect, useRef, useState } from 'react'
import { Paperclip, Eye, Download, Trash2, FileSignature } from 'lucide-react'
import { formatDate, mensagemDeErro } from '@/lib/utils'
import { gerarPdfFile } from '@/lib/pdf-from-text'
import { MODELO_MINUTA_ID, gerarMinutaBuffet } from '@/lib/buffet-eventos'
import { deleteFile, downloadFile, formatFileSize, getFiles, saveFile, viewFile, type StoredFile } from '@/lib/file-storage'

export const CATEGORIAS_ANEXO: Record<string, string> = {
  minuta: 'Minuta do contrato do buffet',
  orcamento: 'Orçamento do buffet',
  contrato_assinado: 'Contrato assinado',
  comprovante: 'Comprovante de pagamento',
  outros: 'Outros',
}
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.xlsx,.xls,.doc,.docx,.txt'
const MAX_MB = 20

export default function AnexosBuffet({ eventoId, nomeEvento, podeExcluir, variaveis }: {
  eventoId: string; nomeEvento: string; podeExcluir: boolean; variaveis?: Record<string, string>
}) {
  const [modelos, setModelos] = useState<StoredFile[]>([])
  const [modeloId, setModeloId] = useState('')
  const [gerando, setGerando] = useState<number | null>(null)
  const [files, setFiles] = useState<StoredFile[]>([])
  const [loading, setLoading] = useState(true)
  const [categoria, setCategoria] = useState('minuta')
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let vivo = true
    getFiles({ module: 'buffet', entityId: eventoId })
      .then(f => { if (vivo) setFiles(f) })
      .catch(e => { if (vivo) setErro(mensagemDeErro(e, 'Não foi possível carregar os documentos.')) })
      .finally(() => { if (vivo) setLoading(false) })
    getFiles({ module: 'buffet', entityId: MODELO_MINUTA_ID })
      .then(m => { if (vivo) { setModelos(m); setModeloId(m[0]?.id ?? '') } })
      .catch(() => {})
    return () => { vivo = false }
  }, [eventoId])

  async function gerarMinuta() {
    if (!modeloId || !variaveis) return
    setGerando(0)
    setErro(null)
    try {
      const texto = await gerarMinutaBuffet(modeloId, variaveis, n => setGerando(n))
      const pdf = await gerarPdfFile(texto, `minuta-buffet-${nomeEvento.replace(/[^\w]+/g, '-').toLowerCase()}.pdf`)
      const salvo = await saveFile(pdf, { module: 'buffet', entityId: eventoId, entityName: nomeEvento, categoria: 'minuta' })
      setFiles(prev => [salvo, ...prev])
      viewFile(salvo.id)
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível gerar a minuta.'))
    } finally {
      setGerando(null)
    }
  }

  async function enviar(e: React.ChangeEvent<HTMLInputElement>) {
    const lista = Array.from(e.target.files ?? [])
    if (!lista.length) return
    setBusy(true)
    setErro(null)
    try {
      for (const f of lista) {
        if (f.size > MAX_MB * 1024 * 1024) { setErro(`"${f.name}" passa de ${MAX_MB} MB e não foi enviado.`); continue }
        const salvo = await saveFile(f, { module: 'buffet', entityId: eventoId, entityName: nomeEvento, categoria })
        setFiles(prev => [salvo, ...prev])
      }
    } catch (err) {
      setErro(mensagemDeErro(err, 'Falha ao anexar o documento.'))
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function excluir(f: StoredFile) {
    if (!confirm(`Excluir o documento "${f.name}"?`)) return
    try {
      await deleteFile(f.id)
      setFiles(prev => prev.filter(x => x.id !== f.id))
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível excluir.'))
    }
  }

  const ordem = Object.keys(CATEGORIAS_ANEXO)
  const ordenados = [...files].sort((a, b) => ordem.indexOf(a.categoria ?? 'outros') - ordem.indexOf(b.categoria ?? 'outros'))

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-app-subtle">Documentos do buffet ({files.length})</h3>
        <div className="flex items-center gap-1.5">
          <select value={categoria} onChange={e => setCategoria(e.target.value)}
            className="rounded-lg border border-app-border2 bg-app-surface2 px-2 py-1.5 text-xs text-app-text focus:outline-none cursor-pointer">
            {Object.entries(CATEGORIAS_ANEXO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={enviar} />
          <button onClick={() => inputRef.current?.click()} disabled={busy}
            className="flex items-center gap-1.5 rounded-lg border border-[#25D366]/30 bg-[#25D366]/10 px-3 py-1.5 text-xs font-medium text-[#128C7E] hover:bg-[#25D366]/20 disabled:opacity-40">
            <Paperclip className="h-3.5 w-3.5" /> {busy ? 'Enviando…' : 'Anexar'}
          </button>
        </div>
      </div>
      {variaveis && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-app-border2/60 bg-app-surface2/30 px-3 py-2 text-xs">
          {modelos.length === 0 ? (
            <span className="text-app-subtle">Para gerar a minuta automaticamente, cadastre o modelo (PDF) em &quot;Cadastros e tabelas&quot; → Modelo de minuta do buffet.</span>
          ) : (
            <>
              <span className="text-app-subtle">Gerar minuta com os dados deste evento:</span>
              {modelos.length > 1 && (
                <select value={modeloId} onChange={e => setModeloId(e.target.value)} className="rounded-lg border border-app-border2 bg-app-surface px-2 py-1 text-xs text-app-text cursor-pointer">
                  {modelos.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              )}
              <button onClick={gerarMinuta} disabled={gerando !== null}
                className="flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 font-semibold text-white hover:bg-[#1fb955] disabled:opacity-60">
                <FileSignature className="h-3.5 w-3.5" />
                {gerando === null ? 'Gerar minuta' : `Gerando… ${gerando > 0 ? `${Math.round(gerando / 1000)} mil caracteres` : '(leva cerca de 1 minuto)'}`}
              </button>
              <span className="text-[11px] text-app-subtle">Salve os dados antes de gerar. Confira a minuta antes de enviar ao cliente.</span>
            </>
          )}
        </div>
      )}
      {erro && <p className="text-xs text-red-500">{erro}</p>}
      {loading ? <p className="text-xs text-app-subtle">Carregando…</p> : files.length === 0 ? (
        <p className="rounded-xl border border-dashed border-app-border2 p-3 text-center text-xs text-app-subtle">
          Nenhum documento. Anexe a minuta e o orçamento do buffet. Eles ficam separados dos documentos da locação.
        </p>
      ) : (
        <div className="divide-y divide-app-border2/50 rounded-xl border border-app-border2/60">
          {ordenados.map(f => (
            <div key={f.id} className="flex items-center gap-2 px-3 py-2 text-xs">
              <span className="shrink-0 rounded-full border border-app-border2 px-2 py-0.5 text-[10px] text-app-muted">{CATEGORIAS_ANEXO[f.categoria ?? 'outros'] ?? f.categoria}</span>
              <span className="min-w-0 flex-1 truncate text-app-text" title={f.name}>{f.name}</span>
              <span className="shrink-0 text-app-subtle">{formatFileSize(f.size)} · {formatDate(f.uploadedAt.slice(0, 10))}</span>
              <button onClick={() => viewFile(f.id)} title="Ver" className="rounded p-1 text-app-subtle hover:bg-app-surface2"><Eye className="h-3.5 w-3.5" /></button>
              <button onClick={() => downloadFile(f.id)} title="Baixar" className="rounded p-1 text-app-subtle hover:bg-app-surface2"><Download className="h-3.5 w-3.5" /></button>
              {podeExcluir && <button onClick={() => excluir(f)} title="Excluir" className="rounded p-1 text-red-400 hover:bg-red-500/10"><Trash2 className="h-3.5 w-3.5" /></button>}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
