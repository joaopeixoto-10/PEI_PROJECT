// Testa a coexistência de duas versões do vocabulário (não precisa da API nem do MongoDB): node testar-versoes.js
// Cria uma v2 temporária, igual à v1 mas com o namespace farol/v2, e no fim apaga-a.
const fs = require("fs");
const path = require("path");

const pastas = ["xsd", "xslt"].map(p => path.join(__dirname, p));
if (pastas.some(p => fs.existsSync(path.join(p, "v2")))) {
  console.log("Já existe uma pasta v2, o teste não a vai substituir.");
  process.exit(1);
}

(async () => {
  try {
    for (const pasta of pastas) {
      fs.mkdirSync(path.join(pasta, "v2"));
      for (const nome of fs.readdirSync(path.join(pasta, "v1"))) {
        const texto = fs.readFileSync(path.join(pasta, "v1", nome), "utf8");
        fs.writeFileSync(path.join(pasta, "v2", nome), texto.replaceAll("farol/v1", "farol/v2"));
      }
    }

    // só agora, porque o xml.js lê as pastas das versões quando é carregado
    const { obterVersao, validarXML, transformarXML } = require("./lib/xml");
    const xmlV1 = fs.readFileSync(path.join(__dirname, "exemplos/validos/solicitacao-testes.xml"), "utf8");

    for (const numero of ["v1", "v2", "v3"]) {
      const xml = xmlV1.replaceAll("farol/v1", `farol/${numero}`);
      const versao = obterVersao(xml);
      const { valido, erros } = await validarXML(xml, `${versao}/farol-solicitacao.xsd`);
      const resultado = valido
        ? `válido, convertido em JSON (${transformarXML(xml, `${versao}/farol-solicitacao-json.xsl`).codigo})`
        : `recusado: ${erros[0]}`;
      console.log(`documento ${numero} -> ${resultado}`);
    }
  } finally {
    for (const pasta of pastas) fs.rmSync(path.join(pasta, "v2"), { recursive: true, force: true });
  }
})();