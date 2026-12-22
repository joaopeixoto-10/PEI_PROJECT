// Funções de tratamento de XML. Exemplos de utilização das bibliotecas no LEIAME.md.
const fs = require("fs");
const path = require("path");
const { validateXML } = require("xmllint-wasm");   // validação XSD
const SaxonJS = require("saxon-js");               // transformações XSLT 3.0

const PASTA_XSD = path.join(__dirname, "..", "xsd");
const PASTA_XSLT = path.join(__dirname, "..", "xslt");

// Valida o documento xml (texto) com o XSD indicado (nome do ficheiro na pasta xsd).
// Deve devolver { valido: true|false, erros: [mensagens] }.
async function validarXML(xml, ficheiroXsd) {
  // TODO
  throw new Error("validarXML ainda não foi implementada");
}

// Converte o documento xml (texto) num objeto JavaScript com a folha XSLT indicada
// (nome do ficheiro na pasta xslt; a folha produz JSON com <xsl:output method="json"/>).
function transformarXML(xml, ficheiroXsl) {
  // TODO
  throw new Error("transformarXML ainda não foi implementada");
}

module.exports = { validarXML, transformarXML };
