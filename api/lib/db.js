// Ligação ao MongoDB, partilhada por todas as rotas: const { obterBd } = require("../lib/db");
const { MongoClient } = require("mongodb");

const cliente = new MongoClient(process.env.MONGODB_URI);
let bd = null;

async function ligar() {
  await cliente.connect();
  bd = cliente.db(process.env.DB_NAME || "nortecsoft");
}

function obterBd() {
  if (!bd) throw new Error("A ligação ao MongoDB ainda não foi feita");
  return bd;
}

module.exports = { ligar, obterBd };
