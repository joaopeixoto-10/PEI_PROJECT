// Teste de ponta a ponta: envia uma solicitação e o seu veredicto e mostra o que ficou no MongoDB.
//   node testar-ponta-a-ponta.js           envia e deixa ficar, para ver no Atlas
//   node testar-ponta-a-ponta.js apagar    apaga o que o teste criou
// Usa o código R024301 porque os CSV vão até R024210 e um código não pode existir nos dois lados.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const { MongoClient } = require("mongodb");
const registoEfeitos = require("./pipelines/registo-efeitos.json");

const API = `http://localhost:${process.env.PORT || 3000}`;
const CODIGO = "R024301";

async function enviar(rota, ficheiro) {
  const r = await fetch(API + rota, {
    method: "POST",
    headers: { "Content-Type": "application/xml" },
    body: fs.readFileSync("exemplos/demonstracao/" + ficheiro, "utf8")
  });
  console.log(`\n${r.status}  POST ${rota}`);
  console.log(await r.json());
}

(async () => {
  const cliente = await MongoClient.connect(process.env.MONGODB_URI);
  const bd = cliente.db(process.env.DB_NAME);

  try {
    if (process.argv[2] === "apagar") {
      const solicitacao = await bd.collection("op_solicitacoes").findOne({ _id: CODIGO });
      if (!solicitacao) return console.log("Não há nada para apagar.");
      const equipa = solicitacao.conteudo.equipa;
      const mes = solicitacao.recebidaEm.toISOString().slice(0, 7);
      const inicioDoMes = new Date(mes + "-01T00:00:00Z");

      await bd.collection("op_solicitacoes").deleteOne({ _id: CODIGO });
      await bd.collection("op_veredictos").deleteOne({ _id: CODIGO });
      await bd.collection("op_cache").deleteOne({ solicitacaoOrigem: CODIGO });
      // Volta a calcular o saldo da equipa sem esta solicitação
      await bd.collection("op_saldos").deleteOne({ _id: `${equipa}-${mes}` });
      await bd.collection("op_solicitacoes").aggregate([
        { $match: { "conteudo.equipa": equipa, recebidaEm: { $gte: inicioDoMes } } },
        ...registoEfeitos.saldos
      ]).toArray();
      return console.log(`Apagado o que o teste criou (${CODIGO}).`);
    }

    await enviar("/solicitacoes", `solicitacao-${CODIGO}.xml`);
    await enviar("/veredictos", `veredicto-${CODIGO}.xml`);

    const semXml = { projection: { xmlOriginal: 0 } };      // o XML também fica guardado, mas é comprido para mostrar
    console.log("\nop_solicitacoes:", await bd.collection("op_solicitacoes").findOne({ _id: CODIGO }, semXml));
    console.log("\nop_veredictos:", await bd.collection("op_veredictos").findOne({ _id: CODIGO }, semXml));
  } finally {
    await cliente.close();
  }
})();