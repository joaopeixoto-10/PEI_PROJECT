// GET /estatisticas/comparacao-templates — Q10: tokens por pedido e taxa de aceitação de cada versão do template.
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarParametros } = require("../lib/parametros");
const pipelineQ10 = require("../pipelines/q10-comparacao-templates.json");

const router = express.Router();

router.get("/estatisticas/comparacao-templates", validarParametros(), async (req, res) => {
  const resultado = await obterBd().collection("ouro_templates_missao").aggregate(pipelineQ10).toArray();
  res.json(resultado);
});

module.exports = router;
