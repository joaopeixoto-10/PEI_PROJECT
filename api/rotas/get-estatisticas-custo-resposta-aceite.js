// GET /estatisticas/custo-resposta-aceite — Q4: custo por resposta aceite e modelo mais eficiente por tipo de tarefa.
// Dentro de cada tarefa, os modelos vêm do mais barato para o mais caro.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros } = require("../lib/parametros");
const pipelineQ4 = require("../pipelines/q04-custo-resposta-aceite.json");

const router = express.Router();

// GET /estatisticas/custo-resposta-aceite?mes=2026-03
router.get("/estatisticas/custo-resposta-aceite", validarParametros("mes"), async (req, res) => {
  const filtro = req.query.mes ? { "_id.mes": req.query.mes } : {};
  const resultado = await obterBd().collection("ouro_desempenho_modelo")
    .aggregate([{ $match: filtro }, ...pipelineQ4])
    .toArray();
  res.json(resultado);
});

module.exports = router;
