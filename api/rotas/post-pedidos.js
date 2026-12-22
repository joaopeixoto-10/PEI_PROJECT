// POST /pedidos — receção de um pedido de assistência em XML (a implementar pelo grupo).
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarXML, transformarXML } = require("../lib/xml");
const { chamarModelo } = require("../lib/llm");
// As pipelines (políticas, cache, ...) ficam em ficheiros JSON próprios na pasta pipelines/ e são importadas aqui:
// const exemplo = require("../pipelines/<ficheiro>.json");

const router = express.Router();

router.post("/pedidos", async (req, res) => {
  const xml = req.body;      // texto do documento (Content-Type: application/xml)

  // TODO: validação (XSD), conversão para JSON (XSLT), políticas, cache, chamada ao modelo,
  //       registo e resposta em JSON, de acordo com o enunciado.

  res.status(501).json({ erro: "por_implementar", mensagem: "POST /pedidos ainda não foi implementado" });
});

module.exports = router;
