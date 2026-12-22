// Testa chamarModelo (com o mock-llm a correr noutra janela): node testar-llm.js
const { chamarModelo } = require("./lib/llm");

(async () => {
  console.log(await chamarModelo({ modeloId: "M2", tipoTarefa: "correcao", prompt: "Corrigir NullPointerException." }));
  console.log(await chamarModelo({ modeloId: "M9", tipoTarefa: "correcao", prompt: "teste" }));      // modelo não existe
  console.log(await chamarModelo({ modeloId: "M1", tipoTarefa: "poesia", prompt: "teste" }));        // tarefa não existe
})();