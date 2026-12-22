// POST /avaliacoes — receção da avaliação de uma resposta em XML (a implementar pelo grupo).
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarXML, transformarXML } = require("../lib/xml");

const router = express.Router();

router.post("/avaliacoes", async (req, res) => {
  const xml = req.body;      // texto do documento (Content-Type: application/xml)

  // TODO: validação (XSD), conversão para JSON (XSLT), registo e resposta, de acordo com o enunciado.

  res.status(501).json({ erro: "por_implementar", mensagem: "POST /avaliacoes ainda não foi implementado" });
});

module.exports = router;
