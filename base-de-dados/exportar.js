// Exporta todas as coleções da base para ficheiros JSON (um documento por linha, Extended JSON).
// Só faz leituras. Usa MONGODB_URI e DB_NAME de api/.env.  Executar: node base-de-dados/exportar.js
const fs = require("fs");
const path = require("path");
const API = path.join(__dirname, "..", "api");
require(path.join(API, "node_modules", "dotenv")).config({ path: path.join(API, ".env"), quiet: true });
const { MongoClient, BSON } = require(path.join(API, "node_modules", "mongodb"));

const DESTINO = path.join(__dirname, "colecoes");

(async () => {
  const cliente = await MongoClient.connect(process.env.MONGODB_URI);
  try {
    const bd = cliente.db(process.env.DB_NAME);
    const nomes = (await bd.listCollections({ type: "collection" }).toArray()).map(c => c.name).sort();
    fs.mkdirSync(DESTINO, { recursive: true });
    const indices = {};
    let total = 0;
    for (const nome of nomes) {
      const ficheiro = fs.openSync(path.join(DESTINO, `${nome}.json`), "w");
      let documentos = 0;
      // promoteValues: false mantém os tipos do BSON (Int32, Double, Long)
      for await (const doc of bd.collection(nome).find({}, { promoteValues: false }).sort({ _id: 1 })) {
        fs.writeSync(ficheiro, BSON.EJSON.stringify(doc, { relaxed: false }) + "\n");
        documentos++;
      }
      fs.closeSync(ficheiro);
      indices[nome] = (await bd.collection(nome).indexes()).filter(i => i.name !== "_id_")
        .map(({ v, ns, ...resto }) => resto);
      total += documentos;
      console.log(`${nome}: ${documentos}`);
    }
    fs.writeFileSync(path.join(__dirname, "indices.json"), JSON.stringify(indices, null, 2) + "\n");
    console.log(`\n${nomes.length} coleções, ${total} documentos exportados.`);
  } finally {
    await cliente.close();
  }
})().catch(e => { console.error("Falhou:", e.message); process.exitCode = 1; });
