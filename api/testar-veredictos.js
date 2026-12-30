// Testa POST /veredictos (com a API a correr noutra janela): node testar-veredictos.js
// Como o POST /solicitacoes ainda não existe, cria 2 solicitações de teste em op_solicitacoes
// e apaga-as no fim, junto com os veredictos de teste.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const { MongoClient } = require("mongodb");

const API = `http://localhost:${process.env.PORT || 3000}`;
const ler = (f) => fs.readFileSync("exemplos/" + f, "utf8");

async function enviar(descricao, xml) {
  const r = await fetch(`${API}/veredictos`, {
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
  const ids = ["R000001", "R000002", "R000009"];

  // solicitações de teste (marcadas com teste: true)
  await bd.collection("op_solicitacoes").insertMany([
    { _id: "R000001", teste: true, estado: "respondido", conteudo: { missao: { tipo: "correcao" } } },
    { _id: "R000002", teste: true, estado: "respondido", conteudo: { missao: { tipo: "testes" } } }
  ]);

  try {
    await enviar("veredicto de testes válido (esperado 201)", ler("validos/veredicto-testes.xml"));
    await enviar("o mesmo outra vez (esperado 409)", ler("validos/veredicto-testes.xml"));
    await enviar("veredicto de correção válido (esperado 201)", ler("validos/veredicto-correcao.xml"));
    await enviar("desfecho inválido (esperado 400)", ler("invalidos/invalido-veredicto-desfecho.xml"));
    await enviar("solicitação que não existe (esperado 422)",
      ler("validos/veredicto-testes.xml").replace("R000002", "R000009"));

    await bd.collection("op_veredictos").deleteMany({ _id: { $in: ids } });
    await enviar("passaram maior que gerados (esperado 422)",
      ler("validos/veredicto-testes.xml").replace(/passaram="\d+"/, 'passaram="20"'));
          await enviar("missão testes sem balancoTestes (esperado 422)",
      ler("validos/veredicto-testes.xml").replace(/<f:balancoTestes[^>]*\/>/, ""));
    await enviar("balancoTestes numa correção (esperado 422)",
      ler("validos/veredicto-testes.xml").replace("R000002", "R000001"));
  } finally {
    // limpeza: a base é partilhada com o grupo
    await bd.collection("op_veredictos").deleteMany({ _id: { $in: ids } });
    await bd.collection("op_solicitacoes").deleteMany({ _id: { $in: ids }, teste: true });
    await cliente.close();
  }
})();