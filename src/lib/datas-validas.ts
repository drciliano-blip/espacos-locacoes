// Trava contra ano digitado errado (ex.: 01/12/0026, 24/09/92026, 04/11/0202):
// a data ia para o banco, o lançamento parecia certo na tela do evento, mas
// sumia do Financeiro do mês. Vale para todo lançamento de receita, conta e
// evento (telas e assistente), porque é chamada nos contextos que gravam.

const ANO_MIN = 2020
const ANO_MAX = 2035

// Lança um erro com mensagem clara se alguma data tiver ano fora do normal.
// rotulos: nome de cada campo, na mesma ordem das datas (para dizer qual corrigir).
export function exigirAnoValido(datas: Record<string, string | null | undefined>) {
  for (const [campo, valor] of Object.entries(datas)) {
    if (!valor) continue
    const m = /^(\d{1,6})-(\d{2})-(\d{2})/.exec(valor)
    const ano = m ? Number(m[1]) : NaN
    if (!m || ano < ANO_MIN || ano > ANO_MAX) {
      const mostrada = m ? `${m[3]}/${m[2]}/${m[1]}` : valor
      throw new Error(`${campo} com ano inválido (${mostrada}). Confira o ano e digite com 4 números, por exemplo ${m ? `${m[3]}/${m[2]}/` : ''}${new Date().getFullYear()}.`)
    }
  }
}
