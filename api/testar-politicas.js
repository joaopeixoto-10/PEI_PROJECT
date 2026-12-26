// Testa as políticas do POST /solicitacoes (com a API e o mock-llm a correr): node testar-politicas.js
// No fim apaga as solicitações de teste e repõe os saldos como estavam, porque a base é partilhada.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const { MongoClient } = require("mongodb");

const API = `http://localhost:${process.env.PORT || 3000}`;
const ler = (f) => fs.readFileSync("exemplos/validos/" + f, "utf8");

async function enviar(descricao, xml) {
  const r = await fetch(`${API}/solicitacoes`, {
    method: "POST",
    headers: { "Content-Type": "application/xml" },
    body: xml
  });
  const corpo = await r.json();
  console.log(`${r.status}  ${descricao}\n     ${JSON.stringify(corpo).slice(0, 140)}`);
}

(async () => {
  const cliente = await MongoClient.connect(process.env.MONGODB_URI);
  const bd = cliente.db(process.env.DB_NAME);
  const mes = new Date().toISOString().slice(0, 7);                       // ex.: 2026-12
  const saldosAntes = await bd.collection("op_saldos").find({ mes }).toArray();
  const ids = ["R000001", "R000002", "R000003", "R000011", "R000012"];

  try {
    await enviar("T05 pede o M4, que tem autorizado (esperado 201)", ler("solicitacao-testes.xml"));
    await enviar("T05 pede o M3, que não tem autorizado (esperado 403 modelo_nao_autorizado)",
      ler("solicitacao-testes.xml").replace("R000002", "R000011").replace('modelo="M4"', 'modelo="M3"'));
    await enviar("T04 manda código confidencial ao M5 (esperado 201)", ler("solicitacao-correcao.xml"));
    await enviar("T04 manda código confidencial ao M1 (esperado 403 dados_confidenciais)",
      ler("solicitacao-correcao.xml").replace("R000001", "R000012").replace('modelo="M5"', 'modelo="M1"'));

    // a T03 fica com o orçamento do mês gasto
    const t03 = await bd.collection("op_equipas").findOne({ _id: "T03" });
    await bd.collection("op_saldos").updateOne(
      { _id: `T03-${mes}` },
      { $set: { equipa: "T03", mes, custoEUR: t03.orcamentoMensalEUR } },
      { upsert: true }
    );
    await enviar("T03 sem orçamento (esperado 403 orcamento_esgotado)", ler("solicitacao-refatorizacao.xml"));

    const saldoT05 = await bd.collection("op_saldos").findOne({ _id: `T05-${mes}` });
    console.log("\nSaldo da T05 depois do pedido aceite:", saldoT05);
  } finally {
        await cliente.db(process.env.DB_NAME).collection("op_cache").deleteMany({ solicitacaoOrigem: { $in: ids } });
    await bd.collection("op_solicitacoes").deleteMany({ _id: { $in: ids } });
    await bd.collection("op_saldos").deleteMany({ mes });
    if (saldosAntes.length) await bd.collection("op_saldos").insertMany(saldosAntes);
    await cliente.close();
  }
})();