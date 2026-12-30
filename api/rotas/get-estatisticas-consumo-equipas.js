// GET /estatisticas/consumo-equipas — Q1: tokens e custo de cada equipa por mês, face ao orçamento.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros } = require("../lib/parametros");
const pipelineQ1 = require("../pipelines/q01-consumo-equipas.json");

const router = express.Router();

// GET /estatisticas/consumo-equipas?mes=2026-03&equipa=T01&acima80=true
router.get("/estatisticas/consumo-equipas", validarParametros("mes", "equipa", "acima80"), async (req, res) => {
  const { mes, equipa, acima80 } = req.query;
  const filtro = {};
  if (mes) filtro["_id.mes"] = mes;
  if (equipa) filtro["_id.equipa"] = equipa;
  if (acima80) filtro.acima80 = acima80 === "true";

  const resultado = await obterBd().collection("ouro_saldo_equipa_mes")
    .aggregate([{ $match: filtro }, ...pipelineQ1])
    .toArray();
  res.json(resultado);
});

module.exports = router;
