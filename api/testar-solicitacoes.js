// Testa POST /solicitacoes (com a API e o mock-llm a correr noutras janelas): node testar-solicitacoes.js
// No fim apaga o que o teste criou, porque a base é partilhada com o grupo.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const { MongoClient } = require("mongodb");

const API = `http://localhost:${process.env.PORT || 3000}`;
const ler = (f) => fs.readFileSync("exemplos/" + f, "utf8");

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
  const solicitacoes = cliente.db(process.env.DB_NAME).collection("op_solicitacoes");
  const inicio = new Date();
  const saldos = cliente.db(process.env.DB_NAME).collection("op_saldos");
  const mes = inicio.toISOString().slice(0, 7);
  const saldosAntes = await saldos.find({ mes }).toArray();
  const ids = ["R000001", "R000002", "R000003", "R000004", "R000005"];

  try {
    for (const nome of fs.readdirSync("exemplos/validos").filter(n => n.startsWith("solicitacao"))) {
      await enviar(`${nome} (esperado 201)`, ler("validos/" + nome));
    }
    await enviar("a de testes outra vez (esperado 409)", ler("validos/solicitacao-testes.xml"));
    await enviar("sensibilidade inválida (esperado 400)", ler("invalidos/invalida-sensibilidade.xml"));
    await enviar("versão do vocabulário que não existe (esperado 400)",
      ler("validos/solicitacao-testes.xml").replace("R000002", "R000097").replaceAll("farol/v1", "farol/v2"));
    await enviar("linhaFim menor que linhaInicio (esperado 400)",
      ler("validos/solicitacao-testes.xml").replace("R000002", "R000098").replace(/linhaFim="\d+"/, 'linhaFim="1"').replace(/linhaInicio="\d+"/, 'linhaInicio="50"'));
    await enviar("modelo que não existe (esperado 403)",
      ler("validos/solicitacao-testes.xml").replace("R000002", "R000099").replace('modelo="M4"', 'modelo="M9"'));

    console.log("\nGuardadas em op_solicitacoes:", await solicitacoes.countDocuments({ recebidaEm: { $gte: inicio } }));
  } finally {
    await solicitacoes.deleteMany({ _id: { $in: [...ids, "R000099"] } });
    await cliente.db(process.env.DB_NAME).collection("op_cache").deleteMany({ solicitacaoOrigem: { $in: ids } });
       await solicitacoes.deleteMany({ motivoRejeicao: { $in: ["xsd_invalido", "pedido_duplicado"] }, recebidaEm: { $gte: inicio } });
    await saldos.deleteMany({ mes });                                   // repõe os saldos como estavam
    if (saldosAntes.length) await saldos.insertMany(saldosAntes);
    await cliente.close();
  }
})();