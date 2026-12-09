// Ferramentas do Assistente de IA para o fechamento do mês pelo extrato
// (09/12/2026): conferência completa do extrato do banco contra o sistema, nos
// dois sentidos, aplicando as "regras da casa" (regras_conciliacao).
//
// Mesmas regras das outras ferramentas: rodam com a sessão de quem pergunta e
// NADA grava daqui. Regra nova volta como cartão que a pessoa confirma.

import type { NivelAcesso } from '@/types'
import { ISO, arred, br, dias, filtroEspaco, norm, parecido, somarDias, texto, todasAsLinhas, type Ferramenta } from './ferramentas-util'

const ehFinanceiro = (r: NivelAcesso) => r === 'admin' || r === 'financeiro'
const ACOES_REGRA = ['transferencia', 'ignorar', 'retirada_socio', 'despesa', 'receita', 'perguntar'] as const
type AcaoRegra = (typeof ACOES_REGRA)[number]

type Regra = {
  id: string; padrao_texto: string; tipo: 'entrada' | 'saida' | 'qualquer'; espaco_id: string | null; acao: AcaoRegra
  socio: string | null; categoria_conta: string | null; subcategoria_conta: string | null; tipo_entrada: string | null; explicacao: string
}

// Movimento já lançado no sistema que deveria aparecer no banco.
type Mov = { id: string; origem: 'receita' | 'conta' | 'repasse'; data: string; valor: number; quem: string; extra?: string; usado?: boolean }

type LinhaExtrato = { n: number; data: string; descricao: string; valor: number; identificador?: string }

const ABS = (n: number) => Math.abs(n)
const mesmoValor = (a: number, b: number) => ABS(ABS(a) - ABS(b)) < 0.01

async function carregarRegras(sb: Parameters<Ferramenta['executar']>[0], espacoId: string): Promise<Regra[]> {
  const { data, error } = await sb.from('regras_conciliacao')
    .select('id, padrao_texto, tipo, espaco_id, acao, socio, categoria_conta, subcategoria_conta, tipo_entrada, explicacao')
    .eq('ativo', true).or(`espaco_id.is.null,espaco_id.eq.${espacoId}`)
  if (error) throw error
  return (data ?? []) as Regra[]
}

// A regra mais específica (padrão mais longo; do espaço antes da geral) vence.
function regraDe(regras: Regra[], l: LinhaExtrato): Regra | undefined {
  const t = norm(l.descricao)
  const sentido = l.valor > 0 ? 'entrada' : 'saida'
  return regras
    .filter(r => (r.tipo === 'qualquer' || r.tipo === sentido) && t.includes(norm(r.padrao_texto)))
    .sort((a, b) => b.padrao_texto.length - a.padrao_texto.length || (a.espaco_id ? -1 : 1) - (b.espaco_id ? -1 : 1))[0]
}

export const FERRAMENTAS_EXTRATO: Record<string, Ferramenta> = {
  conferir_extrato: {
    pode: ehFinanceiro,
    definicao: {
      name: 'conferir_extrato',
      description: 'FECHAMENTO DO MÊS PELO EXTRATO. Confere o extrato inteiro de um espaço num período contra o sistema, nos dois sentidos, e aplica as regras da casa (ex.: aplicação/resgate RDB = dinheiro da empresa; GCR Locação = retirada do Zig). Devolve: conferência do saldo (inicial + movimentos = final); linhas do banco que batem com lançamentos pagos do sistema; linhas explicadas por regra; pares "entrou e saiu" (mesmo valor, até 2 dias); linhas que batem com algo EM ABERTO no sistema (falta dar baixa); linhas sem nada no sistema (perguntar ou lançar); linhas já lançadas no módulo Buffet (não entram no espaço); e lançamentos pagos no sistema que NÃO estão no extrato (pagos por outro meio? data errada?). Para retirada de sócio no começo do mês, mostra o pendente do fechamento do mês anterior (é comum pagar o repasse do mês anterior). Use ANTES de fechar o mês. Envie TODAS as linhas do extrato do período, com o saldo inicial e final se o extrato trouxer. Não grava nada.',
      input_schema: {
        type: 'object',
        properties: {
          espaco: { type: 'string', description: 'Espaço dono da conta bancária' },
          de: { type: 'string', description: 'Início do período do extrato, AAAA-MM-DD' },
          ate: { type: 'string', description: 'Fim do período do extrato, AAAA-MM-DD' },
          saldo_inicial: { type: 'number', description: 'Saldo do começo do período, se o extrato mostrar' },
          saldo_final: { type: 'number', description: 'Saldo do fim do período, se o extrato mostrar' },
          linhas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                data: { type: 'string', description: 'AAAA-MM-DD' },
                descricao: { type: 'string' },
                valor: { type: 'number', description: 'Positivo = entrada (crédito); negativo = saída (débito)' },
                identificador: { type: 'string' },
              },
              required: ['data', 'valor'],
            },
          },
        },
        required: ['espaco', 'de', 'ate', 'linhas'],
      },
    },
    async executar(sb, e) {
      const de = texto(e.de), ate = texto(e.ate)
      if (!ISO.test(de) || !ISO.test(ate) || ate < de) throw new Error('Período inválido (AAAA-MM-DD).')
      const { id, nomes } = await filtroEspaco(sb, e.espaco)
      if (!id) throw new Error('Informe o espaço da conta bancária.')
      const espaco = nomes.get(id)!
      const linhas: LinhaExtrato[] = (Array.isArray(e.linhas) ? e.linhas : []).slice(0, 600)
        .map(l => l as Record<string, unknown>)
        .filter(l => ISO.test(texto(l.data)) && typeof l.valor === 'number' && l.valor !== 0)
        .map((l, i) => ({ n: i + 1, data: texto(l.data), descricao: texto(l.descricao), valor: arred(Number(l.valor)), identificador: texto(l.identificador) || undefined }))
      if (!linhas.length) throw new Error('Nenhuma linha válida (data AAAA-MM-DD e valor diferente de zero).')

      // Saldo: o extrato está completo?
      const somaMov = arred(linhas.reduce((s, l) => s + l.valor, 0))
      const si = typeof e.saldo_inicial === 'number' ? e.saldo_inicial : undefined
      const sf = typeof e.saldo_final === 'number' ? e.saldo_final : undefined
      const saldo = {
        entradas: arred(linhas.filter(l => l.valor > 0).reduce((s, l) => s + l.valor, 0)),
        saidas: arred(linhas.filter(l => l.valor < 0).reduce((s, l) => s + l.valor, 0)),
        movimento_liquido: somaMov,
        ...(si !== undefined && sf !== undefined ? {
          saldo_inicial: si, saldo_final: sf, diferenca: arred(si + somaMov - sf),
          confere: ABS(si + somaMov - sf) < 0.01,
        } : { aviso: 'Sem saldo inicial e final não dá para provar que todas as linhas vieram. Peça o saldo se o extrato mostrar.' }),
      }

      // O que o sistema tem como pago nesse período (folga de 5 dias nas pontas).
      const a = somarDias(de, -5), b = somarDias(ate, 5)
      const [recPagas, contasPagas, repasses, recAbertas, contasAbertas, regras, fechAnt] = await Promise.all([
        todasAsLinhas<Record<string, unknown>>((x, y) => sb.from('receitas').select('id, cliente, descricao, parcela_label, valor, data_recebimento, metodo_pagamento, tipo_entrada').eq('espaco_id', id).eq('status', 'pago').gte('data_recebimento', a).lte('data_recebimento', b).range(x, y)),
        todasAsLinhas<Record<string, unknown>>((x, y) => sb.from('contas_pagar').select('id, descricao, fornecedor, categoria, valor, data_pagamento, repasse_id').eq('espaco_id', id).eq('status', 'pago').gte('data_pagamento', a).lte('data_pagamento', b).range(x, y)),
        todasAsLinhas<Record<string, unknown>>((x, y) => sb.from('repasses_socios').select('id, socio_nome, valor, data, observacoes, receita_id').eq('espaco_id', id).gte('data', a).lte('data', b).range(x, y)),
        todasAsLinhas<Record<string, unknown>>((x, y) => sb.from('receitas').select('id, cliente, descricao, parcela_label, valor, data').eq('espaco_id', id).neq('status', 'pago').gte('data', somarDias(de, -120)).lte('data', somarDias(ate, 60)).range(x, y)),
        todasAsLinhas<Record<string, unknown>>((x, y) => sb.from('contas_pagar').select('id, descricao, fornecedor, valor, data_vencimento').eq('espaco_id', id).neq('status', 'pago').gte('data_vencimento', somarDias(de, -120)).lte('data_vencimento', somarDias(ate, 60)).range(x, y)),
        carregarRegras(sb, id),
        sb.from('fechamentos_mensais').select('data_inicio, data_fim, repasse_socios').eq('espaco_id', id).lt('data_fim', de).order('data_fim', { ascending: false }).limit(1),
      ])
      // Buffet tem módulo próprio: movimento do buffet que passou por esta conta não é do espaço.
      const [bufLanc, bufStaff] = await Promise.all([
        sb.from('buffet_lancamentos').select('id, tipo, data, valor, pessoa, descricao').gte('data', a).lte('data', b).limit(2000),
        sb.from('buffet_staff').select('id, nome, funcao, valor, data_pagamento').gte('data_pagamento', a).lte('data_pagamento', b).limit(2000),
      ])
      const buffet: Mov[] = [
        ...(bufLanc.data ?? []).map(l => ({ id: String(l.id), origem: 'receita' as const, data: String(l.data), valor: (l.tipo === 'entrada' ? 1 : -1) * Number(l.valor), quem: `Buffet · ${l.pessoa ?? ''} ${l.descricao ?? ''}`.trim() })),
        ...(bufStaff.data ?? []).map(l => ({ id: String(l.id), origem: 'conta' as const, data: String(l.data_pagamento), valor: -Number(l.valor), quem: `Buffet · staff ${l.nome} (${l.funcao ?? ''})` })),
      ]

      const sistema: Mov[] = [
        ...recPagas.map(r => ({ id: String(r.id), origem: 'receita' as const, data: String(r.data_recebimento), valor: Number(r.valor), quem: `${r.cliente ?? ''} · ${r.parcela_label ?? r.descricao ?? ''}`, extra: r.metodo_pagamento ? `forma: ${r.metodo_pagamento}` : undefined })),
        ...contasPagas.map(c => ({ id: String(c.id), origem: 'conta' as const, data: String(c.data_pagamento), valor: -Number(c.valor), quem: `${c.descricao}${c.fornecedor ? ` (${c.fornecedor})` : ''}`, extra: `categoria: ${c.categoria}${c.repasse_id ? ' · paga como repasse' : ''}` })),
        // Repasse gerado pela própria parcela (sócio recebeu direto do cliente) não passa pelo banco do espaço.
        ...repasses.filter(r => !r.receita_id).map(r => ({ id: String(r.id), origem: 'repasse' as const, data: String(r.data), valor: -Number(r.valor), quem: `Repasse ${r.socio_nome}${r.observacoes ? ` · ${r.observacoes}` : ''}` })),
      ]
      // Conta paga como repasse e o próprio repasse são o mesmo dinheiro: fica só a conta.
      const repassesDeConta = new Set(contasPagas.map(c => String(c.repasse_id ?? '')).filter(Boolean))
      for (const m of sistema) if (m.origem === 'repasse' && repassesDeConta.has(m.id)) m.usado = true

      // 1) Bate com o que está pago no sistema: mesmo valor e sentido, data até 3 dias; depois até 10 dias.
      const conciliadas: Record<string, unknown>[] = []
      const restantes: LinhaExtrato[] = []
      for (const l of linhas) {
        const cands = sistema.filter(m => !m.usado && Math.sign(m.valor) === Math.sign(l.valor) && mesmoValor(m.valor, l.valor) && dias(m.data, l.data) <= 10)
          .map(m => ({ m, pontos: (10 - dias(m.data, l.data)) + 5 * parecido(l.descricao, m.quem) }))
          .sort((x, y) => y.pontos - x.pontos)
        const melhor = cands[0]
        if (!melhor) { restantes.push(l); continue }
        melhor.m.usado = true
        const dist = dias(melhor.m.data, l.data)
        conciliadas.push({ linha: l.n, data: br(l.data), valor: l.valor, descricao: l.descricao, sistema: `${melhor.m.origem}: ${melhor.m.quem}`, ...(dist > 3 ? { aviso: `data no sistema ${br(melhor.m.data)}, no banco ${br(l.data)}: conferir` } : {}) })
      }

      // 1b) Lançado no módulo Buffet (fica fora do financeiro do espaço).
      const doBuffet: Record<string, unknown>[] = []
      for (const l of restantes.splice(0)) {
        const m = buffet.filter(x => !x.usado && Math.sign(x.valor) === Math.sign(l.valor) && mesmoValor(x.valor, l.valor) && dias(x.data, l.data) <= 10)
          .sort((x, y) => dias(x.data, l.data) - dias(y.data, l.data))[0]
        if (!m) { restantes.push(l); continue }
        m.usado = true
        doBuffet.push({ linha: l.n, data: br(l.data), valor: l.valor, descricao: l.descricao, buffet: m.quem })
      }

      // 2) Regras da casa.
      const pendAnt = new Map<string, number>()
      const fAnt = fechAnt.data?.[0] as { data_inicio: string; data_fim: string; repasse_socios: { socio: string; valorPendente: number }[] | null } | undefined
      for (const s of fAnt?.repasse_socios ?? []) pendAnt.set(norm(s.socio), arred(Number(s.valorPendente)))
      const porRegra: Record<string, unknown>[] = []
      const semRegra: LinhaExtrato[] = []
      const regrasUsadas = new Set<string>()
      for (const l of restantes) {
        const r = regraDe(regras, l)
        if (!r) { semRegra.push(l); continue }
        regrasUsadas.add(r.id)
        const item: Record<string, unknown> = { linha: l.n, data: br(l.data), valor: l.valor, descricao: l.descricao, regra: r.padrao_texto, acao: r.acao, explicacao: r.explicacao }
        if (r.socio) item.socio = r.socio
        if (r.acao === 'retirada_socio' && r.socio && fAnt) {
          const p = pendAnt.get(norm(r.socio))
          item.mes_anterior = {
            fechamento: `${br(fAnt.data_inicio)} a ${br(fAnt.data_fim)}`, pendente_do_socio: p ?? 0,
            leitura: p && p > 0.01 && Number(l.data.slice(8)) <= 15
              ? (ABS(ABS(l.valor) - p) <= Math.max(1, p * 0.01) ? 'mesmo valor do pendente do mês anterior: é o repasse daquele mês (lançar como repasse no último dia do mês anterior).' : 'começo do mês e o sócio tinha pendente no mês anterior: pergunte se é repasse daquele mês.')
              : 'sem pendente no mês anterior: retirada deste mês.',
          }
        }
        if (r.acao === 'despesa') item.sugestao = { categoria: r.categoria_conta, subcategoria: r.subcategoria_conta }
        if (r.acao === 'receita') item.sugestao = { tipo_entrada: r.tipo_entrada }
        porRegra.push(item)
      }

      // 3) Entrou e saiu (mesmo valor, sentidos opostos, até 2 dias): costuma ser dinheiro que voltou/repôs.
      const entraESai: Record<string, unknown>[] = []
      const parados = new Set<number>()
      for (const x of semRegra) {
        if (parados.has(x.n) || x.valor <= 0) continue
        const y = semRegra.find(z => !parados.has(z.n) && z.valor < 0 && mesmoValor(z.valor, x.valor) && dias(z.data, x.data) <= 2)
        if (!y) continue
        parados.add(x.n); parados.add(y.n)
        entraESai.push({ entrada: { linha: x.n, data: br(x.data), descricao: x.descricao }, saida: { linha: y.n, data: br(y.data), descricao: y.descricao }, valor: x.valor, leitura: 'mesmo valor entrou e saiu: provável reposição/estorno, anula. Confirme com o financeiro.' })
      }

      // 4) Bate com algo em aberto no sistema (falta baixa) ou sem nada no sistema.
      const usadosAbertos = new Set<string>()
      const emAberto: Record<string, unknown>[] = []
      const semLancamento: Record<string, unknown>[] = []
      for (const l of semRegra) {
        if (parados.has(l.n)) continue
        const base = { linha: l.n, data: br(l.data), valor: l.valor, descricao: l.descricao, identificador: l.identificador }
        const lista = l.valor > 0
          ? recAbertas.filter(r => mesmoValor(Number(r.valor), l.valor) && !usadosAbertos.has(String(r.id))).map(r => ({ receita_id: String(r.id), quem: `${r.cliente ?? ''} · ${r.parcela_label ?? r.descricao ?? ''}`, vencimento: String(r.data) }))
          : contasAbertas.filter(c => mesmoValor(Number(c.valor), l.valor) && !usadosAbertos.has(String(c.id))).map(c => ({ conta_id: String(c.id), quem: `${c.descricao}${c.fornecedor ? ` (${c.fornecedor})` : ''}`, vencimento: String(c.data_vencimento) }))
        lista.sort((p, q) => (dias(p.vencimento, l.data) - 3 * parecido(l.descricao, p.quem)) - (dias(q.vencimento, l.data) - 3 * parecido(l.descricao, q.quem)))
        if (lista[0]) {
          usadosAbertos.add('receita_id' in lista[0] ? lista[0].receita_id : lista[0].conta_id)
          const nomeBate = parecido(l.descricao, lista[0].quem) > 0
          emAberto.push({ ...base, candidato: { ...lista[0], vencimento: br(lista[0].vencimento) }, confianca: nomeBate ? 'nome e valor batem' : 'só o valor bate (nome diferente): confirme com a pessoa antes', proximo_passo: l.valor > 0 ? 'preparar_baixa (data da linha)' : 'preparar_baixa_conta com via_extrato=true' })
        } else {
          semLancamento.push(base)
        }
      }

      // 5) Pago no sistema dentro do período, mas não está no extrato.
      // Acerto interno (sem dinheiro no banco) vai separado, só para registro.
      const interno = (m: Mov) => /acerto interno|ajuste interno/i.test(`${m.quem} ${m.extra ?? ''}`)
      const foraDoExtrato = sistema.filter(m => !m.usado && m.data >= de && m.data <= ate)
      const soNoSistema = foraDoExtrato.filter(m => !interno(m))
        .map(m => ({ origem: m.origem, id: m.id, data: br(m.data), valor: m.valor, quem: m.quem, extra: m.extra }))
      const acertosInternos = foraDoExtrato.filter(interno).map(m => ({ data: br(m.data), valor: m.valor, quem: m.quem }))

      const resumo = {
        linhas_do_extrato: linhas.length,
        conciliadas: conciliadas.length,
        lancadas_no_buffet: doBuffet.length,
        explicadas_por_regra: porRegra.length,
        pares_entra_e_sai: entraESai.length,
        falta_dar_baixa: emAberto.length,
        sem_lancamento_no_sistema: semLancamento.length,
        pagos_no_sistema_fora_do_extrato: soNoSistema.length,
      }
      return {
        espaco, periodo: { de: br(de), ate: br(ate) }, saldo, resumo,
        conciliadas: conciliadas.length > 60 ? { total: conciliadas.length, com_aviso: conciliadas.filter(c => c.aviso) } : conciliadas,
        lancadas_no_buffet: doBuffet, por_regra: porRegra, entra_e_sai: entraESai, falta_dar_baixa: emAberto,
        sem_lancamento_no_sistema: semLancamento, pagos_no_sistema_fora_do_extrato: soNoSistema, acertos_internos_sem_banco: acertosInternos,
        regras_aplicadas: regrasUsadas.size,
        orientacao: 'Monte para a pessoa UMA lista numerada de pendências (o que não fechou), com valor e data, agrupada: sem lançamento, entra-e-sai, pagos fora do extrato, retiradas de sócio a confirmar. Não pergunte das conciliadas nem das lançadas no Buffet. Movimento de buffet (comida, bebida, staff, insumos de evento com buffet) que aparecer sem lançamento vai para a aba Buffet, nunca para o espaço. Quando a pessoa explicar uma linha que vai se repetir nos próximos meses (mesmo favorecido), ofereça guardar como regra da casa (preparar_regra_conciliacao). Lançamentos: preparar_baixa / preparar_baixa_conta / preparar_conta / preparar_lancamento_socio. Só depois de tudo resolvido, preparar_fechamento.',
      }
    },
  },

  regras_conciliacao: {
    pode: ehFinanceiro,
    definicao: {
      name: 'regras_conciliacao',
      description: 'Lista as regras da casa usadas na conferência do extrato (o que significa cada favorecido/descrição que se repete), de um espaço ou todas.',
      input_schema: { type: 'object', properties: { espaco: { type: 'string' } } },
    },
    async executar(sb, e) {
      const { id, nomes } = await filtroEspaco(sb, e.espaco)
      let q = sb.from('regras_conciliacao').select('id, padrao_texto, tipo, espaco_id, acao, socio, categoria_conta, tipo_entrada, explicacao, created_by_nome, created_at').eq('ativo', true).order('padrao_texto')
      if (id) q = q.or(`espaco_id.is.null,espaco_id.eq.${id}`)
      const { data, error } = await q
      if (error) throw error
      return { regras: (data ?? []).map(r => ({ ...r, espaco: r.espaco_id ? nomes.get(r.espaco_id) : 'todos', created_at: br(r.created_at) })) }
    },
  },

  preparar_regra_conciliacao: {
    pode: ehFinanceiro,
    definicao: {
      name: 'preparar_regra_conciliacao',
      description: 'Prepara uma regra da casa para a conferência do extrato e mostra um cartão para a pessoa confirmar. Use quando ela explicar um movimento que se repete (ex.: "GCR Locação é retirada do Zig", "aplicação RDB é dinheiro da empresa", "Bar Fácil é receita do bar"). padrao_texto: trecho da descrição do extrato que identifica o movimento (nome do favorecido, sem CPF/CNPJ nem valores). acao: transferencia (dinheiro da própria empresa entre contas), ignorar, retirada_socio (informe socio), despesa (informe categoria_conta), receita (informe tipo_entrada), perguntar (sempre perguntar).',
      input_schema: {
        type: 'object',
        properties: {
          padrao_texto: { type: 'string' },
          tipo: { type: 'string', enum: ['entrada', 'saida', 'qualquer'] },
          espaco: { type: 'string', description: 'Espaço. Vazio = vale para todos.' },
          acao: { type: 'string', enum: [...ACOES_REGRA] },
          socio: { type: 'string' },
          categoria_conta: { type: 'string', enum: ['operacional', 'obra', 'financeiro', 'reembolso_evento', 'fundo_caixa'] },
          subcategoria_conta: { type: 'string' },
          tipo_entrada: { type: 'string', enum: ['evento', 'outras_entradas', 'aporte_societario', 'aporte_obra'] },
          explicacao: { type: 'string', description: 'Frase curta com o porquê, nas palavras da pessoa' },
        },
        required: ['padrao_texto', 'acao', 'explicacao'],
      },
    },
    async executar(sb, e, { acoes }) {
      const padrao = norm(texto(e.padrao_texto)).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
      if (padrao.length < 3) throw new Error('O trecho da descrição precisa ter pelo menos 3 letras.')
      const acao = texto(e.acao) as AcaoRegra
      if (!ACOES_REGRA.includes(acao)) throw new Error('Ação inválida.')
      const tipo = (['entrada', 'saida'].includes(texto(e.tipo)) ? texto(e.tipo) : 'qualquer') as Regra['tipo']
      const { id, nomes } = await filtroEspaco(sb, e.espaco)
      if (acao === 'retirada_socio' && !texto(e.socio)) throw new Error('Informe o sócio.')
      const { data: iguais } = await sb.from('regras_conciliacao').select('id, explicacao').eq('ativo', true).eq('padrao_texto', padrao).eq('tipo', tipo)
      const repetida = (iguais ?? [])[0]
      const regra = {
        padrao_texto: padrao, tipo, espacoId: id ?? null, espaco: id ? nomes.get(id)! : 'Todos os espaços', acao,
        socio: texto(e.socio) || undefined, categoriaConta: texto(e.categoria_conta) || undefined,
        subcategoriaConta: texto(e.subcategoria_conta) || undefined, tipoEntrada: texto(e.tipo_entrada) || undefined,
        explicacao: texto(e.explicacao),
      }
      const rotAcao: Record<AcaoRegra, string> = { transferencia: 'dinheiro da própria empresa', ignorar: 'ignorar', retirada_socio: `retirada de ${regra.socio}`, despesa: 'despesa', receita: 'receita', perguntar: 'sempre perguntar' }
      acoes.push({ tipo: 'regra_conciliacao', regra, resumo: `Regra da casa: "${padrao}" (${tipo === 'qualquer' ? 'entrada ou saída' : tipo}) → ${rotAcao[acao]} · ${regra.espaco}` })
      return { ok: true, ...(repetida ? { aviso: `Já existe regra ativa com esse trecho: "${repetida.explicacao}". Confirme se é para criar outra.` } : {}), mensagem: 'Cartão mostrado; a regra só vale depois que a pessoa tocar em "Guardar regra".' }
    },
  },
}
