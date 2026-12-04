'use client'

// Arquivos anexados no chat do assistente (comprovante, boleto, nota), guardados
// na memória da página com um código. A IA recebe só o código e o repassa ao
// cartão; ao confirmar a baixa, o cartão anexa o arquivo no lugar certo do
// sistema (parcela ou conta), como faria a janela da tela. Recarregou a página:
// a memória se perde e o cartão pede para anexar pela janela.

const anexos = new Map<string, File>()

export function guardarAnexo(file: File): string {
  const id = `anx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  anexos.set(id, file)
  return id
}

export function pegarAnexo(id?: string): File | undefined {
  return id ? anexos.get(id) : undefined
}
