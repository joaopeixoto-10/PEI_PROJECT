// GET /estatisticas/estados — EXEMPLO completo de um endpoint (um ficheiro por endpoint).
// A pipeline exportada do MongoDB Compass está em JSON e é importada aqui.
const express = require("express");
const { obterBd } = require("../lib/db");
const pipelinePedidosPorEstado = require("../pipelines/pedidos-por-estado.json");

const router = express.Router();

// converte um parâmetro de data da query string (undefined se não for indicado, null se for inválido)
function data(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return isNaN(d) ? null : d;
}

// GET /estatisticas/estados?desde=2026-01-01&ate=2026-02-01
router.get("/estatisticas/estados", async (req, res) => {
  const desde = data(req.query.desde), ate = data(req.query.ate);
  if (desde === null || ate === null)
    return res.status(400).json({ erro: "parametros_invalidos", mensagem: "desde e ate têm de ser datas (AAAA-MM-DD)" });

  const periodo = {};
  if (desde) periodo.$gte = desde;
  if (ate) periodo.$lt = ate;
  const pipeline = [
    { ...pipelinePedidosPorEstado[0], $match: Object.keys(periodo).length ? { recebidoEm: periodo } : {} },
    ...pipelinePedidosPorEstado.slice(1)
  ];

  const resultado = await obterBd().collection("landing_pedidos")
    .aggregate(pipeline)
    .toArray();
  res.json(resultado);
});

module.exports = router;
