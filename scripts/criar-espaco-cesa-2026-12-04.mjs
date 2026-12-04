// Uso único (04/12/2026): cria o espaço CESA (Centro de Eventos Santo Amaro), igual ao
// "Novo Espaço" da tela (slug 'cesa', o mesmo da tabela de orçamento do assistente),
// com o logo como foto do espaço e o registro no histórico. Não mexe em mais nada.
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/)
  .filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const { data: existe } = await sb.from('espacos').select('id').eq('slug', 'cesa').maybeSingle()
if (existe) throw new Error('Já existe um espaço com slug cesa: nada feito.')

const { data: esp, error } = await sb.from('espacos').insert({
  slug: 'cesa',
  nome: 'CESA',
  endereco: 'Av. Adolfo Pinheiro, 384 – Santo Amaro, São Paulo/SP (galeria Borba Gato)',
  capacidade: 575,
  descricao: 'Centro de Eventos Santo Amaro — plenária com 564 poltronas + 11 espaços para cadeirantes, climatizado, em frente ao metrô Adolfo Pinheiro.',
  status: 'ativo',
}).select().single()
if (error) throw error
console.log('espaço criado:', esp.id, esp.nome)

const logo = readFileSync('C:/Users/usuario/Documents/camilinho/CESA-logo.jpg')
const path = `espacos/${esp.id}/${randomUUID()}-cesa-logo.jpg`
const { error: eu } = await sb.storage.from('arquivos').upload(path, logo, { contentType: 'image/jpeg' })
if (eu) throw new Error('upload do logo: ' + eu.message)
const { data: arq, error: ef } = await sb.from('files').insert({
  name: 'cesa-logo.jpg', mime_type: 'image/jpeg', size: logo.length, module: 'espacos',
  entity_id: esp.id, entity_name: esp.nome, categoria: 'logo', storage_path: path, uploaded_by: null,
}).select('id').single()
if (ef) throw new Error('registro do logo: ' + ef.message)
const { error: eff } = await sb.from('espacos').update({ foto_file_id: arq.id }).eq('id', esp.id)
if (eff) throw new Error('foto do espaço: ' + eff.message)
console.log('logo ok')

await sb.from('atividades').insert({ tipo: 'espaco', acao: 'Espaço criado', detalhes: 'CESA (Centro de Eventos Santo Amaro) · pelo Claude Code', espaco_id: esp.id, usuario_id: null, usuario_nome: 'Claude Code' })
console.log('histórico ok')
