'use client'

// Etapa 3 do assistente: ações que gravam com um toque, direto do chat.
// Usa as MESMAS funções das telas do sistema (com travas de mês fechado e as
// permissões de quem clicou), registra no histórico de atividades que foi
// pelo Assistente de IA e devolve como desfazer.

import { useReceitas, type BaixaReceitaInput, type Receita } from '@/contexts/ReceitasContext'
import { useContasPagar } from '@/contexts/ContasPagarContext'
import { useEventos } from '@/contexts/EventosContext'
import { useAtividades } from '@/contexts/AtividadesContext'
import { normalizarTexto } from '@/lib/conciliacao-bancaria'
import { deleteFile, getFiles, hashFile, saveFile, type StoredFile } from '@/lib/file-storage'
import type { AcaoProposta } from '@/lib/assistente/ferramentas'
import type { CategoriaContaPagar, ContaPagar, Evento } from '@/types'
import { pegarAnexo } from './anexos-chat'
import { createClient } from '@/lib/supabase/client'
import { nomeDoUsuarioAtual } from '@/lib/buffet'

const SEM_ANEXO = 'O comprovante anexado no chat não está mais nesta página (ela foi recarregada). Anexe o arquivo de novo no chat, ou use "Abrir para ajustar" e anexe na janela.'

// Sobe o arquivo do chat no lugar em que a tela o guardaria, depois de conferir
// se o mesmo arquivo (pelo conteúdo) já comprova outro lançamento. Devolve o id
// do arquivo salvo, para apagar se a gravação seguinte falhar ou for desfeita.
async function anexarDoChat(anexoId: string, destino: Parameters<typeof saveFile>[1], modulosParaConferir: StoredFile['module'][]): Promise<string> {
  const file = pegarAnexo(anexoId)
  if (!file) throw new Error(SEM_ANEXO)
  const hash = await hashFile(file)
  const existentes = (await Promise.all(modulosParaConferir.map(m => getFiles({ module: m })))).flat()
  const igual = existentes.find(f => f.fileHash === hash)
  if (igual) throw new Error(`Este comprovante já está anexado em "${igual.entityName}" (${igual.uploadedAt.slice(0, 10).split('-').reverse().join('/')}). Confira antes: pode ser pagamento lançado em dobro.`)
  const salvo = await saveFile(file, { ...destino, fileHash: hash })
  return salvo.id
}

export type AcaoBaixa = Extract<AcaoProposta, { tipo: 'baixa' }>
export type AcaoConta = Extract<AcaoProposta, { tipo: 'conta' }>
export type AcaoEditarEvento = Extract<AcaoProposta, { tipo: 'editar_evento' }>
export type AcaoBaixaConta = Extract<AcaoProposta, { tipo: 'baixa_conta' }>
export type AcaoRegraConciliacao = Extract<AcaoProposta, { tipo: 'regra_conciliacao' }>

// Formas que gravam direto. Repasse de sócio e lucro de sócio têm regras
// próprias (geram repasse): só pela janela "Editar parcela".
export const FORMAS_DIRETAS = ['PIX', 'Transferência', 'Dinheiro', 'Cartão de Crédito', 'Cartão de Débito', 'Cheque']

// Categorias que lançam direto; retirada de sócio e fundo de caixa só pela tela.
const CATEGORIAS_DIRETAS = ['operacional', 'obra', 'financeiro', 'reembolso_evento']

const brl = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
const brData = (d: string) => d.split('-').reverse().join('/')
export const hojeISO = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

export function useExecutorAcoes() {
  const { receitas, updateReceita } = useReceitas()
  const { contas, addConta, deleteConta, updateConta, darBaixa: pagarConta } = useContasPagar()
  const { eventos, updateEvento } = useEventos()
  const { logAtividade } = useAtividades()

  const registrar = (acao: string, detalhes: string, espaco?: string) =>
    logAtividade({ tipo: 'financeiro', acao, detalhes: `${detalhes} · pelo Assistente de IA`, espaco }).catch(() => { /* o registro não pode travar a ação */ })

  function parcelaDe(a: AcaoBaixa): Receita | undefined {
    return receitas.find(r => r.id === a.receitaId)
  }

  // Dá baixa na parcela inteira; devolve a função que volta como estava.
  async function darBaixa(a: AcaoBaixa, dataPagamento: string, forma: string): Promise<() => Promise<void>> {
    const p = parcelaDe(a)
    if (!p) throw new Error('Parcela ainda carregando ou sem acesso. Tente de novo em instantes.')
    if (p.status === 'pago') throw new Error('Esta parcela já está paga.')
    if (!FORMAS_DIRETAS.includes(forma)) throw new Error('Para essa forma de pagamento, use "Abrir para ajustar".')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataPagamento) || dataPagamento > hojeISO()) throw new Error('Data de pagamento inválida (não pode ser futura).')
    const patch: BaixaReceitaInput = {
      status: 'pago', valor: p.valor, data: p.data, dataRecebimento: dataPagamento, metodoPagamento: forma,
      observacoes: p.observacoes, comprovanteInstituicao: p.comprovanteInstituicao, comprovanteIdentificador: p.comprovanteIdentificador,
      parcelaLabel: p.parcelaLabel ?? p.descricao, socioRepasse: p.socioResponsavel,
    }
    // Comprovante do chat: vai para a parcela (o mesmo lugar da janela "Editar
    // parcela"), que é o que o dono vê no Plano de Pagamento do evento. Ou fica
    // tudo (arquivo + baixa) ou nada.
    const arquivoId = a.anexoId
      ? await anexarDoChat(a.anexoId, { module: 'receitas', entityId: p.id, entityName: p.parcelaLabel ?? p.descricao, espaco: p.espaco, categoria: 'comprovante' }, ['receitas', 'agenda'])
      : undefined
    try {
      await updateReceita(p.id, patch)
    } catch (e) {
      if (arquivoId) await deleteFile(arquivoId).catch(() => {})
      throw e
    }
    const rotulo = `${p.cliente ?? p.descricao} · ${p.parcelaLabel ?? p.descricao} · ${brl(p.valor)} · pago em ${brData(dataPagamento)} (${forma})${arquivoId ? ' · com comprovante' : ''}`
    await registrar('Baixa de parcela', rotulo, p.espaco)
    return async () => {
      if (arquivoId) await deleteFile(arquivoId)
      await updateReceita(p.id, {
        status: p.status, valor: p.valor, data: p.data, dataRecebimento: p.dataRecebimento, horaRecebimento: p.horaRecebimento,
        metodoPagamento: p.metodoPagamento, observacoes: p.observacoes, comprovanteInstituicao: p.comprovanteInstituicao,
        comprovanteIdentificador: p.comprovanteIdentificador, parcelaLabel: p.parcelaLabel, socioRepasse: p.socioResponsavel,
      })
      await registrar('Baixa desfeita', rotulo, p.espaco)
    }
  }

  // Conta que já parece lançada (mesmo valor e espaço, mesmo mês, mesmo fornecedor ou descrição).
  function possivelDuplicada(a: AcaoConta): ContaPagar | undefined {
    const c = a.campos
    const mes = c.vencimento.slice(0, 7)
    const nome = normalizarTexto(c.fornecedor || c.descricao)
    return contas.find(x => x.valor === c.valor && x.espaco === c.espaco
      && (x.dataVencimento?.slice(0, 7) === mes || x.dataPagamento?.slice(0, 7) === mes)
      && (normalizarTexto(x.fornecedor) === nome || normalizarTexto(x.descricao) === nome))
  }

  function podeLancarDireto(a: AcaoConta): boolean {
    return CATEGORIAS_DIRETAS.includes(a.campos.categoria)
  }

  async function lancarConta(a: AcaoConta): Promise<() => Promise<void>> {
    const c = a.campos
    if (!podeLancarDireto(a)) throw new Error('Essa categoria é lançada só pela tela de Contas a Pagar.')
    const conta: ContaPagar = {
      id: crypto.randomUUID(), descricao: c.descricao, espaco: c.espaco as ContaPagar['espaco'],
      categoria: c.categoria as CategoriaContaPagar, subcategoria: c.subcategoria as ContaPagar['subcategoria'],
      valor: c.valor, status: 'pendente', dataVencimento: c.vencimento, fornecedor: c.fornecedor, observacoes: c.observacoes,
    }
    await addConta(conta)
    // Boleto/nota do chat fica anexado na conta, como no anexo do formulário "Nova Conta".
    let arquivoId: string | undefined
    if (a.anexoId) {
      try {
        arquivoId = await anexarDoChat(a.anexoId, { module: 'contas', entityId: conta.id, entityName: c.descricao, espaco: c.espaco === 'Todos' ? undefined : c.espaco }, [])
      } catch (e) {
        await deleteConta(conta.id).catch(() => {})
        throw e
      }
    }
    const rotulo = `${c.descricao} · ${brl(c.valor)} · venc. ${brData(c.vencimento)}${arquivoId ? ' · com documento' : ''}`
    await registrar('Conta a pagar lançada', rotulo, c.espaco)
    return async () => {
      if (arquivoId) await deleteFile(arquivoId)
      await deleteConta(conta.id)
      await registrar('Lançamento desfeito', rotulo, c.espaco)
    }
  }

  // Aplica os campos propostos no evento (o objeto inteiro vai para o banco,
  // como na edição da tela); desfazer volta o evento como estava.
  async function editarEvento(a: AcaoEditarEvento): Promise<() => Promise<void>> {
    const ev = eventos.find(e => e.id === a.eventoId)
    if (!ev) throw new Error('Evento ainda carregando ou sem acesso. Tente de novo em instantes.')
    const novo: Evento = { ...ev, ...(a.alteracoes as Partial<Evento>) }
    if (!/^\d{2}:\d{2}/.test(novo.horaInicio ?? '') || !/^\d{2}:\d{2}/.test(novo.horaFim ?? '')) throw new Error('Informe o horário de início e de término do evento.')
    await updateEvento(novo)
    return async () => { await updateEvento(ev) }
  }

  // Conta paga com um toque: com o comprovante do chat (salvo na conta, como na
  // janela "Dar baixa") ou pelo extrato do banco na conciliação (o extrato faz
  // as vezes do comprovante, como em "Criar lançamento" da tela de Conciliação).
  async function pagarContaPeloExtrato(a: AcaoBaixaConta): Promise<() => Promise<void>> {
    const c = contas.find(x => x.id === a.contaId)
    if (!c) throw new Error('Conta ainda carregando ou sem acesso. Tente de novo em instantes.')
    if (c.status === 'pago') throw new Error('Esta conta já está paga.')
    const data = a.dataPagamento
    if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data > hojeISO()) throw new Error('Data de pagamento inválida.')
    if (!a.anexoId && !a.viaExtrato) throw new Error('A baixa de conta exige o comprovante: use "Abrir e dar baixa".')
    const espaco = c.espaco === 'Todos' ? undefined : c.espaco
    const arquivoId = a.anexoId
      ? await anexarDoChat(a.anexoId, { module: 'contas', entityId: c.id, entityName: c.descricao, espaco, categoria: 'comprovante_pagamento' }, ['contas'])
      : undefined
    try {
      await pagarConta(c.id, data, a.horaPagamento, arquivoId ? a.instituicao : 'Extrato bancário', a.identificador)
    } catch (e) {
      if (arquivoId) await deleteFile(arquivoId).catch(() => {})
      throw e
    }
    const rotulo = `${c.descricao} · ${brl(c.valor)} · pago em ${brData(data)} (${arquivoId ? 'com comprovante' : 'pelo extrato'})`
    await registrar('Conta paga', rotulo, espaco)
    return async () => {
      if (arquivoId) await deleteFile(arquivoId)
      await updateConta(c)
      await registrar('Pagamento desfeito', rotulo, c.espaco === 'Todos' ? undefined : c.espaco)
    }
  }

  // Guarda a regra da casa; desfazer só desativa (fica no histórico da tabela).
  async function guardarRegra(a: AcaoRegraConciliacao): Promise<() => Promise<void>> {
    const r = a.regra
    const sb = createClient()
    const { data, error } = await sb.from('regras_conciliacao').insert({
      padrao_texto: r.padrao_texto, tipo: r.tipo, espaco_id: r.espacoId, acao: r.acao, socio: r.socio ?? null,
      categoria_conta: r.categoriaConta ?? null, subcategoria_conta: r.subcategoriaConta ?? null, tipo_entrada: r.tipoEntrada ?? null,
      explicacao: r.explicacao, created_by_nome: (await nomeDoUsuarioAtual()) ?? null,
    }).select('id').single()
    if (error) throw error
    const rotulo = `Regra da casa "${r.padrao_texto}" · ${r.explicacao}`
    await registrar('Regra de conciliação criada', rotulo, r.espacoId ? r.espaco : undefined)
    return async () => {
      const { error: e2 } = await sb.from('regras_conciliacao').update({ ativo: false, updated_at: new Date().toISOString() }).eq('id', data.id)
      if (e2) throw e2
      await registrar('Regra de conciliação desativada', rotulo, r.espacoId ? r.espaco : undefined)
    }
  }

  return { parcelaDe, darBaixa, possivelDuplicada, podeLancarDireto, lancarConta, editarEvento, pagarContaPeloExtrato, guardarRegra }
}
