// Pagamento de staff de um evento (controladores, seguranças, bombeiros,
// ambulância...): o assistente junta o que a pessoa passou no chat e o cartão
// gera o PDF. Mesma regra da Calculadora de Staff: a diária vale até 8 h e a
// hora extra é 1/8 da diária (ou o valor que a pessoa informar).

export interface ItemStaff {
  funcao: string
  quantidade: number
  diaria: number
  horasExtras: number
  valorHoraExtra: number
  valorPorPessoa: number
  subtotal: number
  recebedor?: string // nome de quem recebe por esse item
}

export interface Recebedor {
  nome: string
  referente?: string // ex.: "6 controladores de acesso e 4 bombeiros"
  documento?: string // CPF/CNPJ
  banco?: string
  agencia?: string
  conta?: string
  pix?: string
  valor?: number // total a pagar a essa pessoa/empresa (calculado pelos itens)
}

export interface PagamentoStaff {
  evento: { cliente: string; nome?: string; data?: string; espaco?: string; horario?: string; publico?: number }
  itens: ItemStaff[]
  recebedores: Recebedor[]
  total: number
  observacoes?: string
}

const arred = (n: number) => Math.round(n * 100) / 100

export function montarPagamentoStaff(entrada: {
  evento: PagamentoStaff['evento']
  itens: { funcao: string; quantidade: number; diaria: number; horas_extras?: number; valor_hora_extra?: number; recebedor?: string }[]
  recebedores?: Recebedor[]
  observacoes?: string
}): PagamentoStaff {
  const itens: ItemStaff[] = entrada.itens
    .filter(i => i.funcao && i.quantidade > 0)
    .map(i => {
      const horasExtras = Math.max(0, Number(i.horas_extras) || 0)
      const valorHoraExtra = arred(i.valor_hora_extra !== undefined && i.valor_hora_extra !== null ? Number(i.valor_hora_extra) : i.diaria / 8)
      const valorPorPessoa = arred(i.diaria + valorHoraExtra * horasExtras)
      return { funcao: i.funcao, quantidade: i.quantidade, diaria: arred(i.diaria), horasExtras, valorHoraExtra, valorPorPessoa, subtotal: arred(valorPorPessoa * i.quantidade), recebedor: i.recebedor || undefined }
    })
  const norm = (s?: string) => (s ?? '').trim().toLowerCase()
  const recebedores = (entrada.recebedores ?? []).map(r => {
    const meus = itens.filter(i => norm(i.recebedor) && norm(i.recebedor) === norm(r.nome))
    return { ...r, valor: meus.length ? arred(meus.reduce((s, i) => s + i.subtotal, 0)) : r.valor }
  })
  return { evento: entrada.evento, itens, recebedores, total: arred(itens.reduce((s, i) => s + i.subtotal, 0)), observacoes: entrada.observacoes || undefined }
}
