// Cálculo dos dois orçamentos do Assistente de IA. Tudo aqui é determinístico:
// a IA só lê a mensagem e escreve a resposta; preço sai sempre da tabela.

import type { TabelaEspaco } from './tabelas-espacos'

export type TipoDia = 'normal' | 'vespera' | 'feriado'

export const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

export interface DadosEvento {
  cliente: string
  empresa: string
  telefone: string
  email: string
  tipoEvento: string
  data: string // AAAA-MM-DD (primeiro dia)
  datasExtras?: string[] // evento de mais de um dia: os outros dias (AAAA-MM-DD)
  convidados: number | null
  duracaoHoras: number | null
  tipoDia: TipoDia
  observacoes: string
}

export const DADOS_VAZIOS: DadosEvento = {
  cliente: '', empresa: '', telefone: '', email: '', tipoEvento: '', data: '', datasExtras: [],
  convidados: null, duracaoHoras: null, tipoDia: 'normal', observacoes: '',
}

export interface LinhaOrcamento {
  descricao: string
  detalhe?: string
  prestador?: string
  valor: number
}

export interface Parcela {
  descricao: string
  valor: number
  vencimento?: string // AAAA-MM-DD
}

// Data ISO sem fuso: new Date('2026-12-11') vira 10/12 às 21h em São Paulo.
export function dataLocal(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

export function isoDe(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function br(iso?: string): string {
  return iso ? iso.split('-').reverse().join('/') : '—'
}

export function diaDaSemana(iso: string): string {
  const d = dataLocal(iso)
  return d ? DIAS_SEMANA[d.getDay()] : ''
}

// Todos os dias do evento, em ordem (o primeiro é dados.data).
export function diasDoEvento(dados: Pick<DadosEvento, 'data' | 'datasExtras'>): string[] {
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)
  return [...new Set([dados.data, ...(dados.datasExtras ?? [])].filter(ok))].sort()
}

// "Qua, 22/09/2027" ou "Qua 22/09 e Qui 23/09/2027".
export function datasPorExtenso(dados: Pick<DadosEvento, 'data' | 'datasExtras'>): string {
  const dias = diasDoEvento(dados)
  const abrev = (iso: string) => { const d = dataLocal(iso); return d ? ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()] : '' }
  if (dias.length === 0) return ''
  if (dias.length === 1) return `${abrev(dias[0])}, ${br(dias[0])}`
  const curto = (iso: string) => br(iso).slice(0, 5)
  return dias.map((d, i) => `${abrev(d)} ${i === dias.length - 1 ? br(d) : curto(d)}`).join(dias.length === 2 ? ' e ' : ', ')
}

export interface OpcoesLocacao {
  montagem: boolean
  staffComplementar: number
  valorManual: number | null // espaço sem tabela, ou ajuste combinado
}

export function linhasLocacao(t: TabelaEspaco, dados: DadosEvento, op: OpcoesLocacao): LinhaOrcamento[] {
  const dias = diasDoEvento(dados)
  const linhas: LinhaOrcamento[] = []
  const detalhe = [t.endereco, `até ${t.capacidade.toLocaleString('pt-BR')} pessoas`, `até ${t.horasInclusas} h de evento${dias.length > 1 ? ' por dia' : ''}`].filter(Boolean).join(' · ')
  if (op.valorManual !== null && op.valorManual > 0) {
    // Valor combinado com a equipe: uma linha só, com todos os dias.
    const rotulo = dias.length > 1 ? `Locação · ${dias.length} dias (${datasPorExtenso(dados)})` : dias.length ? `Locação · ${DIAS_SEMANA[dataLocal(dias[0])!.getDay()]}` : 'Locação'
    linhas.push({ descricao: `${rotulo} — ${t.nome}`, detalhe, valor: op.valorManual })
  } else if (dias.length === 0 || t.semTabela) {
    linhas.push({ descricao: `Locação — ${t.nome}`, detalhe, valor: 0 })
  } else {
    // Cada dia pela tabela do seu dia da semana (véspera/feriado vale para evento de um dia).
    dias.forEach((iso, i) => {
      const d = dataLocal(iso)!
      const dia = d.getDay()
      let base = t.precos[dia]
      let rotulo = `Locação · ${DIAS_SEMANA[dia]}`
      if (dias.length === 1 && dados.tipoDia === 'vespera' && t.vespera) { base = t.vespera; rotulo = 'Locação · véspera de feriado' }
      else if (dias.length === 1 && dados.tipoDia === 'feriado' && t.feriado) { base = t.feriado; rotulo = 'Locação · feriado' }
      linhas.push({ descricao: `${rotulo}${dias.length > 1 ? `, ${br(iso)}` : ''} — ${t.nome}`, detalhe: i === 0 ? detalhe : undefined, valor: base })
      if (d.getMonth() === 11 && t.acrescimoDezembroPct && base > 0) {
        linhas.push({ descricao: `Acréscimo de dezembro (${t.acrescimoDezembroPct}% sobre a locação${dias.length > 1 ? ` de ${br(iso)}` : ''})`, valor: Math.round(base * t.acrescimoDezembroPct) / 100 })
      }
    })
  }
  if (op.montagem && t.montagemDiaAnterior) {
    linhas.push({ descricao: 'Montagem 1 dia antes', valor: t.montagemDiaAnterior })
  }
  if (op.staffComplementar > 0) {
    linhas.push({
      descricao: 'Staff complementar obrigatório',
      detalhe: dados.convidados ? `Dimensionado para ${dados.convidados.toLocaleString('pt-BR')} convidados, conforme contrato do espaço` : 'Conforme contrato do espaço',
      valor: op.staffComplementar,
    })
  }
  return linhas
}

export function soma(linhas: LinhaOrcamento[]): number {
  return Math.round(linhas.reduce((s, l) => s + (Number(l.valor) || 0), 0) * 100) / 100
}

// Parcelas na regra do espaço (ex.: 50% na reserva, 50% até 8 dias antes).
// Última parcela absorve o arredondamento.
export function parcelas(total: number, regra: { descricao: string; pct: number; diasAntes?: number }[], dataEvento: string): Parcela[] {
  const d = dataLocal(dataEvento)
  let acumulado = 0
  return regra.map((r, i) => {
    const valor = i === regra.length - 1 ? Math.round((total - acumulado) * 100) / 100 : Math.round(total * r.pct) / 100
    acumulado += valor
    let vencimento: string | undefined
    if (d && r.diasAntes) {
      const v = new Date(d)
      v.setDate(v.getDate() - r.diasAntes)
      vencimento = isoDe(v)
    }
    return { descricao: `${r.pct}% ${r.descricao.charAt(0).toLowerCase()}${r.descricao.slice(1)}`, valor, vencimento }
  })
}

// Número do par de orçamentos. Sem tabela no banco nesta etapa: data + hora
// garantem que dois orçamentos do mesmo dia não se repitam na prática.
export function novoNumero(agora = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `EL-${agora.getFullYear()}-${p(agora.getMonth() + 1)}${p(agora.getDate())}-${p(agora.getHours())}${p(agora.getMinutes())}`
}
