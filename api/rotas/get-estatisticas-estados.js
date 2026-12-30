// GET /estatisticas/estados — número de pedidos por estado (respondido, cache ou rejeitado).
// É o endpoint do projeto base, adaptado à prata_solicitacoes e com a mesma validação dos outros.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros } = require("../lib/parametros");
const pipelinePedidosPorEstado = require("../pipelines/pedidos-por-estado.json");

const router = express.Router();

// GET /estatisticas/estados?desde=2026-01-01&ate=2026-02-01
router.get("/estatisticas/estados", validarParametros("desde", "ate"), async (req, res) => {
  const { desde, ate } = req.query;
  const dia = {};
  if (desde) dia.$gte = desde;
  if (ate) dia.$lt = ate;
  const filtro = Object.keys(dia).length ? { "tempo.dia": dia } : {};

  const resultado = await obterBd().collection("prata_solicitacoes")
    .aggregate([{ $match: filtro }, ...pipelinePedidosPorEstado])
    .toArray();
  res.json(resultado);
});

module.exports = router;
