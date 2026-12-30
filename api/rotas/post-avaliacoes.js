// POST /veredictos — receção do veredicto (avaliação) de uma resposta, em XML.
// Contrato comum: coleção op_veredictos, _id = código da solicitação avaliada.
const express = require("express");
const { obterBd } = require("../lib/db");
const { obterVersao, validarXML, transformarXML } = require("../lib/xml");

const router = express.Router();

router.post("/veredictos", async (req, res) => {
  const xml = req.body;      // texto do documento (Content-Type: application/xml)
  if (typeof xml !== "string" || xml.trim() === "") {
    return res.status(400).json({ erro: "corpo_vazio", mensagem: "Enviar o veredicto em XML (Content-Type: application/xml)" });
  }

  // 1. Validação com o XSD
  const versao = obterVersao(xml);      // pelo namespace do elemento raiz: v1
  const validacao = await validarXML(xml, `${versao}/farol-veredicto.xsd`);
  if (!validacao.valido) {
    return res.status(400).json({ erro: "xsd_invalido", errosValidacao: validacao.erros });
  }

  // 2. Conversão para JSON com o XSLT
  const conteudo = transformarXML(xml, `${versao}/farol-veredicto-json.xsl`);

  const bd = obterBd();
  const veredictos = bd.collection("op_veredictos");

  // 3. Uma solicitação só pode ter um veredicto aceite
  const anterior = await veredictos.findOne({ _id: conteudo.solicitacao });
  if (anterior && anterior.aceite) {
    return res.status(409).json({ erro: "veredicto_duplicado", mensagem: `A solicitação ${conteudo.solicitacao} já tem um veredicto aceite` });
  }

  // 4. Regras que o XSD 1.0 não consegue verificar (contrato comum)
  const solicitacao = await bd.collection("op_solicitacoes").findOne({ _id: conteudo.solicitacao });
  let motivoRecusa = null;
  if (!solicitacao) {
    motivoRecusa = "solicitacao_inexistente";
  } else if (!["respondido", "cache"].includes(solicitacao.estado)) {
    motivoRecusa = "solicitacao_nao_respondida";
  } else if (conteudo.testes && solicitacao.conteudo.missao.tipo !== "testes") {
    motivoRecusa = "balanco_so_em_testes";
      } else if (!conteudo.testes && solicitacao.conteudo.missao.tipo === "testes") {
    motivoRecusa = "balanco_em_falta";
  } else if (conteudo.testes && conteudo.testes.passaram > conteudo.testes.gerados) {
    motivoRecusa = "passaram_excede_gerados";
  }

  // 5. Registo (aceite ou recusado) em op_veredictos
  const documento = {
    _id: conteudo.solicitacao,
    recebidoEm: new Date(),
    xmlOriginal: xml,
    conteudo,
    aceite: motivoRecusa === null,
    motivoRecusa
  };
  await veredictos.replaceOne({ _id: documento._id }, documento, { upsert: true });

  // 6. Resposta em JSON
  if (motivoRecusa) {
    return res.status(422).json({ erro: motivoRecusa, solicitacao: conteudo.solicitacao, aceite: false });
  }
  res.status(201).json({ solicitacao: conteudo.solicitacao, aceite: true, desfecho: conteudo.desfecho });
});

module.exports = router;