// Testa a cache do POST /solicitacoes (com a API e o mock-llm a correr): node testar-cache.js
// No fim apaga o que o teste criou e repõe os saldos, porque a base é partilhada com o grupo.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const { MongoClient } = require("mongodb");

const API = `http://localhost:${process.env.PORT || 3000}`;
const xml = fs.readFileSync("exemplos/validos/solicitacao-testes.xml", "utf8");
const RESUMO = "Gerar testes unitários Jest";

async function enviar(descricao, corpoXml) {
  const inicio = Date.now();
  const r = await fetch(`${API}/solicitacoes`, {
    method: "POST",
    headers: { "Content-Type": "application/xml" },
    body: corpoXml
  });
  const corpo = await r.json();
  console.log(`${r.status}  ${descricao}\n     estado: ${corpo.estado}, custo: ${corpo.consumo?.custoEUR}, demorou ${Date.now() - inicio} ms`);
}

(async () => {
  const cliente = await MongoClient.connect(process.env.MONGODB_URI);
  const bd = cliente.db(process.env.DB_NAME);
  const mes = new Date().toISOString().slice(0, 7);
  const saldosAntes = await bd.collection("op_saldos").find({ mes }).toArray();
  const ids = ["R000021", "R000022", "R000023", "R000024"];

  try {
    await enviar("1. pedido novo (esperado 201 respondido)", xml.replace("R000002", "R000021"));
    await enviar("2. o mesmo pedido, outro código (esperado 200 cache)", xml.replace("R000002", "R000022"));
    await enviar("3. resumo em maiúsculas e com espaços a mais (esperado 200 cache)",
      xml.replace("R000002", "R000023").replace(RESUMO, "GERAR   testes unitários  JEST"));
    await enviar("4. mesmo resumo, mas outro código de programa (esperado 201 respondido)",
      xml.replace("R000002", "R000024").replace("bruto * 0.9", "bruto * 0.5"));

    const [entrada] = await bd.collection("op_cache").find({ solicitacaoOrigem: "R000021" }).toArray();
    console.log("\nEntrada em op_cache:", entrada);
  } finally {
    await bd.collection("op_cache").deleteMany({ solicitacaoOrigem: { $in: ids } });
    await bd.collection("op_solicitacoes").deleteMany({ _id: { $in: ids } });
    await bd.collection("op_saldos").deleteMany({ mes });
    if (saldosAntes.length) await bd.collection("op_saldos").insertMany(saldosAntes);
    await cliente.close();
  }
})();