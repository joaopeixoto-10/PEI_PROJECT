// GET /estatisticas/distribuicao-pedidos — Q2: pedidos por tipo de tarefa, linguagem e projeto, num período.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros, filtroPeriodo } = require("../lib/parametros");
const pipelineQ2 = require("../pipelines/q02-distribuicao-pedidos.json");

const router = express.Router();

// GET /estatisticas/distribuicao-pedidos?desde=2026-03-01&ate=2026-04-01
router.get("/estatisticas/distribuicao-pedidos", validarParametros("desde", "ate"), async (req, res) => {
  // O $match fica no início para usar o índice q2_dia; dentro do $facet já não seria possível.
  const [resultado] = await obterBd().collection("ouro_procura_diaria")
    .aggregate([{ $match: filtroPeriodo(req.query) }, ...pipelineQ2])
    .toArray();
  res.json(resultado);
});

module.exports = router;
