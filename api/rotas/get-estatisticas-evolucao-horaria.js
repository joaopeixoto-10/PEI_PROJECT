// GET /estatisticas/evolucao-horaria — Q7: pedidos e latência média por hora do dia, com as três horas de maior procura.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros, filtroPeriodo } = require("../lib/parametros");
const pipelineQ7 = require("../pipelines/q07-evolucao-horaria.json");

const router = express.Router();

// GET /estatisticas/evolucao-horaria?desde=2026-03-01&ate=2026-04-01
router.get("/estatisticas/evolucao-horaria", validarParametros("desde", "ate"), async (req, res) => {
  const resultado = await obterBd().collection("ouro_procura_horaria")
    .aggregate([{ $match: filtroPeriodo(req.query) }, ...pipelineQ7])
    .toArray();
  res.json(resultado);
});

module.exports = router;
