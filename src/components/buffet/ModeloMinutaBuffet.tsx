'use client'

// Modelo de minuta do contrato do buffet (PDF). Separado das minutas dos
// espaços: fica em files com module='buffet' e entity_id='modelo_minuta'.
// A ficha do evento usa este modelo para gerar a minuta de cada cliente.

import { useEffect, useRef, useState } from 'react'
import { Eye, FileText, Paperclip, Trash2 } from 'lucide-react'
import { formatDate, mensagemDeErro } from '@/lib/utils'
import { deleteFile, getFiles, saveFile, viewFile, type StoredFile } from '@/lib/file-storage'
import { MODELO_MINUTA_ID } from '@/lib/buffet-eventos'

export default function ModeloMinutaBuffet({ podeEditar }: { podeEditar: boolean }) {
  const [modelos, setModelos] = useState<StoredFile[]>([])
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let vivo = true
    getFiles({ module: 'buffet', entityId: MODELO_MINUTA_ID }).then(m => { if (vivo) setModelos(m) }).catch(() => {})
    return () => { vivo = false }
  }, [])

  async function enviar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setErro(null)
    if (f.type !== 'application/pdf') { setErro('O modelo precisa estar em PDF para o sistema conseguir ler.'); return }
    setBusy(true)
    try {
      const salvo = await saveFile(f, { module: 'buffet', entityId: MODELO_MINUTA_ID, entityName: 'Modelo de minuta do buffet', categoria: 'modelo_minuta' })
      setModelos(prev => [salvo, ...prev])
    } catch (err) {
      setErro(mensagemDeErro(err, 'Falha ao enviar o modelo.'))
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function excluir(m: StoredFile) {
    if (!confirm(`Excluir o modelo "${m.name}"? As minutas já geradas continuam nos eventos.`)) return
    await deleteFile(m.id)
    setModelos(prev => prev.filter(x => x.id !== m.id))
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-app-text">Modelo de minuta do buffet</h2>
        {podeEditar && (
          <>
            <input ref={inputRef} type="file" accept=".pdf" className="hidden" onChange={enviar} />
            <button onClick={() => inputRef.current?.click()} disabled={busy}
              className="flex items-center gap-1.5 rounded-lg border border-[#25D366]/30 bg-[#25D366]/10 px-3 py-1.5 text-xs font-medium text-[#128C7E] hover:bg-[#25D366]/20 disabled:opacity-40">
              <Paperclip className="h-3.5 w-3.5" /> {busy ? 'Enviando…' : 'Enviar modelo (PDF)'}
            </button>
          </>
        )}
      </div>
      <p className="text-xs text-app-subtle">
        Contrato só do buffet, separado da locação. Pode ser um contrato já preenchido de outro evento: ao gerar, o sistema troca cliente, data, local, convidados, menu e valores pelos dados do evento.
      </p>
      {erro && <p className="text-xs text-red-500">{erro}</p>}
      {modelos.length === 0 ? (
        <p className="rounded-xl border border-dashed border-app-border2 p-3 text-center text-xs text-app-subtle">Nenhum modelo cadastrado.</p>
      ) : (
        <div className="divide-y divide-app-border2/50 rounded-xl border border-app-border2/60">
          {modelos.map(m => (
            <div key={m.id} className="flex items-center gap-2 px-3 py-2 text-xs">
              <FileText className="h-3.5 w-3.5 text-app-subtle" />
              <span className="flex-1 truncate text-app-text">{m.name}</span>
              <span className="text-app-subtle">{formatDate(m.uploadedAt.slice(0, 10))}</span>
              <button onClick={() => viewFile(m.id)} title="Ver" className="rounded p-1 text-app-subtle hover:bg-app-surface2"><Eye className="h-3.5 w-3.5" /></button>
              {podeEditar && <button onClick={() => excluir(m)} title="Excluir" className="rounded p-1 text-red-400 hover:bg-red-500/10"><Trash2 className="h-3.5 w-3.5" /></button>}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
