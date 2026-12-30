// GET /estatisticas/taxa-aceitacao — Q3: respostas aceites (com ou sem alterações) por modelo e tipo de tarefa.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros } = require("../lib/parametros");
const pipelineQ3 = require("../pipelines/q03-taxa-aceitacao.json");

const router = express.Router();

// GET /estatisticas/taxa-aceitacao?mes=2026-03
router.get("/estatisticas/taxa-aceitacao", validarParametros("mes"), async (req, res) => {
  const filtro = req.query.mes ? { "_id.mes": req.query.mes } : {};
  const [resultado] = await obterBd().collection("ouro_desempenho_modelo")
    .aggregate([{ $match: filtro }, ...pipelineQ3])
    .toArray();
  res.json(resultado);
});

module.exports = router;
