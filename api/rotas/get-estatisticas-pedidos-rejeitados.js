// GET /estatisticas/pedidos-rejeitados — Q6: rejeições por motivo, equipa e semana, com a estimativa do consumo evitado.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros } = require("../lib/parametros");
const pipelineQ6 = require("../pipelines/q06-pedidos-rejeitados.json");

const router = express.Router();

// GET /estatisticas/pedidos-rejeitados?motivo=orcamento_esgotado&equipa=T03&semana=2026-W13
router.get("/estatisticas/pedidos-rejeitados", validarParametros("motivo", "equipa", "semana"), async (req, res) => {
  const { motivo, equipa, semana } = req.query;
  const filtro = {};
  if (motivo) filtro["_id.motivo"] = motivo;
  if (equipa) filtro["_id.equipa"] = equipa;
  if (semana) filtro["_id.semanaIso"] = semana;

  const [resultado] = await obterBd().collection("ouro_rejeicoes_semana")
    .aggregate([{ $match: filtro }, ...pipelineQ6])
    .toArray();
  res.json(resultado);
});

module.exports = router;
