// Serviço web que simula um fornecedor de LLM (NeuroCloud).
// Executar com: npm start   (porta definida em PORT, por omissão 4000)
const express = require("express");
const { gerar, listarModelos, ErroModelo } = require("./modelo");

const app = express();
app.use(express.json({ limit: "2mb" }));

// GET /v1/modelos -> modelos disponíveis
app.get("/v1/modelos", (req, res) => res.json(listarModelos()));

// POST /v1/respostas  { modeloId, tipoTarefa, prompt } -> resposta do modelo
app.post("/v1/respostas", async (req, res) => {
  const { modeloId, tipoTarefa, prompt } = req.body ?? {};
  res.json(await gerar({ modeloId, tipoTarefa, prompt }));
});

app.use((req, res) => res.status(404).json({ erro: "rota_inexistente", mensagem: `${req.method} ${req.path}` }));

app.use((err, req, res, next) => {
  if (err instanceof ErroModelo) return res.status(err.status).json({ erro: err.codigo, mensagem: err.message });
  if (err.type === "entity.parse.failed") return res.status(400).json({ erro: "json_invalido", mensagem: "Corpo do pedido não é JSON válido" });
  console.error(err);
  res.status(500).json({ erro: "erro_interno", mensagem: "Erro interno do modelo" });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Mock do LLM em http://localhost:${PORT}  (POST /v1/respostas, GET /v1/modelos)`));
