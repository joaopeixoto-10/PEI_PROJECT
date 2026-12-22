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
  const caminhoXsd = path.join(PASTA_XSD, ficheiroXsd);      // ex.: xsd/v1/farol-solicitacao.xsd
  const pastaDoXsd = path.dirname(caminhoXsd);

  // o XSD principal faz xs:include do farol-tipos.xsd, por isso vai no preload
  const tipos = path.join(pastaDoXsd, "farol-tipos.xsd");

  const resultado = await validateXML({
    xml: [{ fileName: "documento.xml", contents: xml }],
    schema: [{ fileName: path.basename(caminhoXsd), contents: fs.readFileSync(caminhoXsd, "utf8") }],
    preload: [{ fileName: "farol-tipos.xsd", contents: fs.readFileSync(tipos, "utf8") }]
  });

  return {
    valido: resultado.valid,
    erros: resultado.errors.map(e => e.message)
  };
}

// Converte o documento xml (texto) num objeto JavaScript com a folha XSLT indicada
// (nome do ficheiro na pasta xslt; a folha produz JSON com <xsl:output method="json"/>).
function transformarXML(xml, ficheiroXsl) {
  const xsl = fs.readFileSync(path.join(PASTA_XSLT, ficheiroXsl), "utf8");
  const json = SaxonJS.XPath.evaluate(
    "transform(map{'stylesheet-text': $xsl, 'source-node': parse-xml($xml), 'delivery-format': 'serialized'})?output",
    [],
    { params: { xsl, xml } }
  );
  return JSON.parse(json);
}

module.exports = { validarXML, transformarXML };
