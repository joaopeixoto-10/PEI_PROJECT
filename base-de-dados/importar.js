// Repõe a base exportada, com os índices, numa base VAZIA. Se já existirem coleções, não altera nada.
// Usa MONGODB_URI e DB_NAME de api/.env.  Executar: node base-de-dados/importar.js
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const API = path.join(__dirname, "..", "api");
require(path.join(API, "node_modules", "dotenv")).config({ path: path.join(API, ".env"), quiet: true });
const { MongoClient, BSON } = require(path.join(API, "node_modules", "mongodb"));

const ORIGEM = path.join(__dirname, "colecoes");

(async () => {
  const cliente = await MongoClient.connect(process.env.MONGODB_URI);
  try {
    const bd = cliente.db(process.env.DB_NAME);
    if ((await bd.listCollections().toArray()).length) {
      throw new Error(`a base "${bd.databaseName}" já tem coleções. Usar uma base vazia.`);
    }
    const indices = JSON.parse(fs.readFileSync(path.join(__dirname, "indices.json"), "utf8"));
    let total = 0;
    for (const nome of Object.keys(indices)) {
      const colecao = await bd.createCollection(nome);
      const linhas = readline.createInterface({ input: fs.createReadStream(path.join(ORIGEM, `${nome}.json`)), crlfDelay: Infinity });
      let lote = [], documentos = 0;
      const gravar = async () => { if (lote.length) await colecao.insertMany(lote); documentos += lote.length; lote = []; };
      for await (const linha of linhas) {
        if (linha) lote.push(BSON.EJSON.parse(linha, { relaxed: false }));
        if (lote.length === 1000) await gravar();
      }
      await gravar();
      for (const { key, ...opcoes } of indices[nome]) await colecao.createIndex(key, opcoes);
      total += documentos;
      console.log(`${nome}: ${documentos}`);
    }
    console.log(`\n${Object.keys(indices).length} coleções, ${total} documentos importados.`);
  } finally {
    await cliente.close();
  }
})().catch(e => { console.error("Falhou:", e.message); process.exitCode = 1; });
