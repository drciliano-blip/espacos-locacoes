'use client'

// PDF do pagamento do staff de um evento, no padrão visual da E&L (mesmas
// cores e logo dos orçamentos). Montado pelo cartão do assistente.

import { formatCurrency } from '@/lib/utils'
import type { PagamentoStaff } from '@/lib/assistente/pagamento-staff'

const NAVY = '#072A43'
const GOLD = '#9A7937'
const CREME = '#F7F3EC'
const br = (iso?: string) => (iso ? iso.split('-').reverse().join('/') : '')
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const dia = (iso?: string) => (iso ? DIAS[new Date(iso + 'T12:00:00').getDay()] : '')

export default function PagamentoStaffPDF({ doc }: { doc: PagamentoStaff }) {
  const ev = doc.evento
  const temExtra = doc.itens.some(i => i.horasExtras > 0)
  return (
    <div style={{ background: CREME, color: NAVY, fontFamily: 'Helvetica, Arial, sans-serif' }} className="px-8 pt-8 pb-7">
      <style>{'@page { size: A4; margin: 0 } html, body { background: ' + CREME + ' !important }'}</style>

      <div className="flex items-end justify-between gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logos/espacos-e-locacoes.png" alt="Espaços e Locações" className="h-[38px] w-auto" />
        <div className="text-right text-[10px] font-bold tracking-[0.12em] leading-relaxed">
          <p>PAGAMENTO DE STAFF</p>
          <p style={{ color: GOLD }}>EMITIDO EM {new Date().toLocaleDateString('pt-BR')}</p>
        </div>
      </div>
      <div className="my-4 h-px" style={{ background: GOLD }} />

      <p className="text-[9px] font-bold tracking-[0.3em]" style={{ color: GOLD }}>EVENTO</p>
      <p className="mt-1 text-[22px] font-bold uppercase leading-tight">{ev.nome || ev.cliente}</p>
      {ev.nome && ev.cliente && ev.nome !== ev.cliente && <p className="mt-1 text-[11px] uppercase tracking-[0.08em]">{ev.cliente}</p>}

      <div className="mt-4 grid grid-cols-4 text-white" style={{ background: NAVY }}>
        {[
          ['Data', ev.data ? `${br(ev.data)} (${dia(ev.data)})` : '—'],
          ['Espaço', ev.espaco || '—'],
          ['Horário', ev.horario || '—'],
          ['Público', ev.publico ? `${ev.publico.toLocaleString('pt-BR')} pessoas` : '—'],
        ].map(([k, v], i) => (
          <div key={k} className="px-2.5 py-2 text-[8px] uppercase tracking-[0.12em]" style={{ color: '#c9d3da', borderRight: i < 3 ? '1px solid #2c4a5e' : undefined }}>
            {k}<p className="mt-0.5 text-[11px] font-bold normal-case tracking-normal text-white">{v}</p>
          </div>
        ))}
      </div>

      <p className="mt-6 text-[13px] font-bold uppercase tracking-wide">Equipe e valores</p>
      <p className="mb-2 text-[8px] font-bold tracking-[0.2em]" style={{ color: GOLD }}>DIÁRIA ATÉ 8 HORAS · HORA EXTRA = 1/8 DA DIÁRIA</p>
      {/* Divs em vez de <table>: a regra de impressão do sistema pinta o texto das tabelas de escuro. */}
      <div className="text-[10px]">
        <div className="flex px-2.5 py-1.5 text-[8.5px] font-bold uppercase tracking-[0.1em] text-white" style={{ background: NAVY }}>
          <div className="flex-1">Função</div>
          <div className="w-[34px] text-right">Qtd.</div>
          <div className="w-[70px] text-right">Diária</div>
          {temExtra && <div className="w-[66px] text-right">H. extras</div>}
          {temExtra && <div className="w-[78px] text-right">Valor h. extra</div>}
          <div className="w-[74px] text-right">Por pessoa</div>
          <div className="w-[80px] text-right">Subtotal</div>
        </div>
        {doc.itens.map((i, k) => (
          <div key={k} className="flex items-start bg-white px-2.5 py-1.5" style={{ borderBottom: '1px solid #e2dacb' }}>
            <div className="flex-1">{i.funcao}{i.recebedor && <span className="block text-[8.5px]" style={{ color: '#5b6b78' }}>Recebe: {i.recebedor}</span>}</div>
            <div className="w-[34px] text-right">{i.quantidade}</div>
            <div className="w-[70px] text-right">{formatCurrency(i.diaria)}</div>
            {temExtra && <div className="w-[66px] text-right">{i.horasExtras || '—'}</div>}
            {temExtra && <div className="w-[78px] text-right">{i.horasExtras ? formatCurrency(i.valorHoraExtra) : '—'}</div>}
            <div className="w-[74px] text-right">{formatCurrency(i.valorPorPessoa)}</div>
            <div className="w-[80px] text-right font-semibold">{formatCurrency(i.subtotal)}</div>
          </div>
        ))}
        <div className="flex px-2.5 py-2 text-[11.5px] font-bold text-white" style={{ background: NAVY }}>
          <div className="flex-1">Total a pagar</div>
          <div className="text-right">{formatCurrency(doc.total)}</div>
        </div>
      </div>

      {doc.recebedores.length > 0 && (
        <>
          <p className="mt-6 text-[13px] font-bold uppercase tracking-wide">Dados para pagamento</p>
          <p className="mb-2 text-[8px] font-bold tracking-[0.2em]" style={{ color: GOLD }}>CONFIRA OS DADOS ANTES DE TRANSFERIR</p>
          <div className="grid grid-cols-2 gap-2.5">
            {doc.recebedores.map((r, k) => (
              <div key={k} className="bg-white px-3 py-2.5 text-[10px] leading-relaxed" style={{ borderLeft: `3px solid ${GOLD}` }}>
                <p className="text-[11px] font-bold">{r.nome}</p>
                {r.referente && <p style={{ color: '#5b6b78' }}>{r.referente}</p>}
                {r.valor !== undefined && <p className="font-semibold">Valor: {formatCurrency(r.valor)}</p>}
                {r.documento && <p>CPF/CNPJ: {r.documento}</p>}
                {r.banco && <p>Banco: {r.banco}</p>}
                {(r.agencia || r.conta) && <p>{r.agencia ? `Agência: ${r.agencia}` : ''}{r.agencia && r.conta ? ' · ' : ''}{r.conta ? `Conta: ${r.conta}` : ''}</p>}
                {r.pix && <p>PIX: {r.pix}</p>}
              </div>
            ))}
          </div>
        </>
      )}

      {doc.observacoes && <p className="mt-5 text-[9.5px]" style={{ color: '#5b6b78' }}>{doc.observacoes}</p>}

      <div className="mt-8 h-px" style={{ background: GOLD }} />
      <p className="mt-2 text-[8.5px] font-bold tracking-[0.12em]">ESPAÇOS &amp; LOCAÇÕES</p>
      <p className="text-[8px]">WhatsApp (11) 95080-0033 · espacoselocacoes@gmail.com</p>
    </div>
  )
}
