// Chave da cache (contrato comum): SHA-256 do pedido normalizado.
// Dois pedidos equivalentes dão a mesma chave; qualquer diferença dá uma chave diferente.
const crypto = require("crypto");

// minúsculas, sem espaços a mais: "  Gerar   TESTES " -> "gerar testes"
function normalizar(texto) {
  return texto.toLowerCase().replace(/\s+/g, " ").trim();
}

function calcularChave(conteudo) {
  // o código não passa a minúsculas, porque "Total" e "total" são nomes diferentes
  const codigo = conteudo.ficheiros.flatMap(f => f.excertos.map(e => e.codigo.trim()));

  const texto = [
    conteudo.limites.modelo,
    conteudo.missao.tipo,
    conteudo.linguagem,
    conteudo.templateVersao,
    normalizar(conteudo.resumo),
    JSON.stringify(conteudo.missao.detalhes),
    JSON.stringify(codigo)
  ].join(" | ");

  return crypto.createHash("sha256").update(texto, "utf8").digest("hex");
}

module.exports = { calcularChave };