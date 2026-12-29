// Funções de tratamento de XML. Exemplos de utilização das bibliotecas no LEIAME.md.
const fs = require("fs");
const path = require("path");
const { validateXML } = require("xmllint-wasm");   // validação XSD
const SaxonJS = require("saxon-js");               // transformações XSLT 3.0

const PASTA_XSD = path.join(__dirname, "..", "xsd");
const PASTA_XSLT = path.join(__dirname, "..", "xslt");

// Lê todos os ficheiros das pastas de versão (v1, ...) de uma pasta.
// Devolve um objeto { "v1/farol-solicitacao.xsd": "texto do ficheiro", ... }.
function lerFicheiros(pasta) {
  const textos = {};
  for (const versao of fs.readdirSync(pasta)) {
    const pastaVersao = path.join(pasta, versao);
    if (!fs.statSync(pastaVersao).isDirectory()) continue;    // salta o LEIAME.md
    for (const nome of fs.readdirSync(pastaVersao)) {
      textos[`${versao}/${nome}`] = fs.readFileSync(path.join(pastaVersao, nome), "utf8");
    }
  }
  return textos;
}

// Os XSD e as folhas XSLT são lidos uma só vez, quando a API arranca, e não em cada pedido.
const XSD = lerFicheiros(PASTA_XSD);
const XSLT = lerFicheiros(PASTA_XSLT);

// Descobre a versão do vocabulário pelo namespace do elemento raiz (contrato comum):
// https://nortecsoft.pt/farol/v1 -> "v1". A v1 e uma futura v2 podem assim coexistir.
const NAMESPACE = "https://nortecsoft.pt/farol/";

function obterVersao(xml) {
  try {
    const uri = SaxonJS.XPath.evaluate("string(namespace-uri(parse-xml($xml)/*))", [], { params: { xml } });
    return uri.startsWith(NAMESPACE) ? uri.slice(NAMESPACE.length) : "desconhecida";
  } catch {
    return "v1";      // XML mal formado: a validação com o XSD indica o erro
  }
}

// Valida o documento xml (texto) com o XSD indicado (ex.: "v1/farol-solicitacao.xsd").
// Deve devolver { valido: true|false, erros: [mensagens] }.
async function validarXML(xml, ficheiroXsd) {
  const versao = path.dirname(ficheiroXsd);      // ex.: v1
  if (!XSD[ficheiroXsd]) {
    return { valido: false, erros: [`Versão do vocabulário não suportada (${versao}): o namespace tem de ser ${NAMESPACE}v1`] };
  }

  // o XSD principal faz xs:include do farol-tipos.xsd, por isso vai no preload
  const resultado = await validateXML({
    xml: [{ fileName: "documento.xml", contents: xml }],
    schema: [{ fileName: path.basename(ficheiroXsd), contents: XSD[ficheiroXsd] }],
    preload: [{ fileName: "farol-tipos.xsd", contents: XSD[`${versao}/farol-tipos.xsd`] }]
  });

  return {
    valido: resultado.valid,
    erros: resultado.errors.map(e => e.message)
  };
}

// Converte o documento xml (texto) num objeto JavaScript com a folha XSLT indicada
// (ex.: "v1/farol-solicitacao-json.xsl"; a folha produz JSON com <xsl:output method="json"/>).
function transformarXML(xml, ficheiroXsl) {
  const xsl = XSLT[ficheiroXsl];
  const json = SaxonJS.XPath.evaluate(
    "transform(map{'stylesheet-text': $xsl, 'source-node': parse-xml($xml), 'delivery-format': 'serialized'})?output",
    [],
    { params: { xsl, xml } }
  );
  return JSON.parse(json);
}

module.exports = { obterVersao, validarXML, transformarXML };
