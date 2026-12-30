// GET /estatisticas/testes-que-passam — Q8: percentagem de testes gerados que passam, por linguagem e por modelo.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros } = require("../lib/parametros");
const pipelineQ8 = require("../pipelines/q08-testes-que-passam.json");

const router = express.Router();

// GET /estatisticas/testes-que-passam?mes=2026-03
router.get("/estatisticas/testes-que-passam", validarParametros("mes"), async (req, res) => {
  const filtro = req.query.mes ? { "_id.mes": req.query.mes } : {};
  const [resultado] = await obterBd().collection("ouro_desempenho_modelo")
    .aggregate([{ $match: filtro }, ...pipelineQ8])
    .toArray();
  res.json(resultado);
});

module.exports = router;
