// Gateway de IA da NortecSoft (TP de PEI)
// Executar com: npm start   (npm run dev reinicia ao gravar)
require("dotenv").config({ quiet: true });          // lê o ficheiro .env
const express = require("express");
const fs = require("fs");
const path = require("path");
const YAML = require("yaml");
const swaggerUi = require("swagger-ui-express");
const db = require("./lib/db");

const app = express();
app.use(express.json());                              // corpo em JSON -> req.body (objeto)
app.use(express.text({ type: ["application/xml", "text/xml"], limit: "2mb" }));   // corpo em XML -> req.body (texto)

// Endpoints: um ficheiro por endpoint na pasta rotas (ex.: post-pedidos.js, get-estatisticas-estados.js).
// Todos os ficheiros .js da pasta são carregados; cada um exporta um express.Router().
const pastaRotas = path.join(__dirname, "rotas");
for (const ficheiro of fs.readdirSync(pastaRotas).filter(f => f.endsWith(".js")).sort()) {
  app.use(require(path.join(pastaRotas, ficheiro)));
  console.log(`rota carregada: rotas/${ficheiro}`);
}

// Documentação: especificação OpenAPI em http://localhost:3000/docs
const especificacao = YAML.parse(fs.readFileSync(path.join(__dirname, "openapi.yaml"), "utf8"));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(especificacao));

// Rota inexistente e erros não tratados (sempre em JSON)
app.use((req, res) => res.status(404).json({ erro: "rota_inexistente", mensagem: `${req.method} ${req.path}` }));
app.use((err, req, res, next) => {
  console.error(err);
  // Nos erros 5xx o detalhe fica só no terminal: a mensagem original pode ter o endereço da base de dados
  const estado = err.status || 500;
  const mensagem = estado >= 500 ? "Erro interno do servidor" : err.message;
  res.status(estado).json({ erro: err.codigo || "erro_interno", mensagem });
});

const PORT = process.env.PORT || 3000;
db.ligar()
  .then(() => app.listen(PORT, () => console.log(`API em http://localhost:${PORT}  (documentação em /docs)`)))
  .catch((e) => { console.error("Não foi possível ligar ao MongoDB:", e.message); process.exit(1); });
