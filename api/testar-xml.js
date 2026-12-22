// Testa validarXML e transformarXML com os exemplos (correr na pasta api: node testar-xml.js)
const fs = require("fs");
const path = require("path");
const { validarXML, transformarXML } = require("./lib/xml");

(async () => {
  for (const pasta of ["validos", "invalidos"]) {
    for (const nome of fs.readdirSync(path.join("exemplos", pasta))) {
      const xml = fs.readFileSync(path.join("exemplos", pasta, nome), "utf8");
      const tipo = nome.includes("veredicto") ? "veredicto" : "solicitacao";
      const r = await validarXML(xml, `v1/farol-${tipo}.xsd`);
      console.log(r.valido ? "VÁLIDO  " : "INVÁLIDO", pasta + "/" + nome, r.valido ? "" : "-> " + r.erros[0]);
      if (r.valido) {
        const obj = transformarXML(xml, `v1/farol-${tipo}-json.xsl`);
        console.log("         JSON:", JSON.stringify(obj).slice(0, 90) + "...");
      }
    }
  }
})();