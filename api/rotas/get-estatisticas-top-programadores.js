// GET /estatisticas/top-programadores — Q5: os 10 programadores com maior consumo num período.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros, filtroPeriodo } = require("../lib/parametros");
const pipelineQ5 = require("../pipelines/q05-top-programadores.json");

const router = express.Router();

// GET /estatisticas/top-programadores?desde=2026-03-01&ate=2026-04-01&ordenar=custo
router.get("/estatisticas/top-programadores", validarParametros("desde", "ate", "ordenar"), async (req, res) => {
  // A pipeline ordena por tokens. Com ordenar=custo troca-se só esse estágio $sort
  // (o outro $sort, por dia, serve para o $first escolher a equipa e o perfil mais recentes).
  const pipeline = req.query.ordenar === "custo"
    ? pipelineQ5.map(estagio => estagio.$sort?.tokens ? { $sort: { custoEUR: -1, _id: 1 } } : estagio)
    : pipelineQ5;

  const resultado = await obterBd().collection("ouro_consumo_programador_dia")
    .aggregate([{ $match: filtroPeriodo(req.query) }, ...pipeline])
    .toArray();
  res.json(resultado);
});

module.exports = router;
