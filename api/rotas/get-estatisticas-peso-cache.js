// GET /estatisticas/peso-cache — Q9: percentagem de pedidos respondidos pela cache e poupança estimada, por mês.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros } = require("../lib/parametros");
const pipelineQ9 = require("../pipelines/q09-peso-cache.json");

const router = express.Router();

// GET /estatisticas/peso-cache?mes=2026-03
router.get("/estatisticas/peso-cache", validarParametros("mes"), async (req, res) => {
  const filtro = req.query.mes ? { _id: req.query.mes } : {};      // nesta coleção o _id é o próprio mês
  const resultado = await obterBd().collection("ouro_cache_mes")
    .aggregate([{ $match: filtro }, ...pipelineQ9])
    .toArray();
  res.json(resultado);
});

module.exports = router;
