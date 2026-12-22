// Comunicação com o serviço que simula o modelo (mock-llm), através de HTTP.
// Interface do serviço e exemplos de invocação: ../mock-llm/LEIAME.md e ../mock-llm/exemplos/
const LLM_URL = process.env.LLM_URL || "http://localhost:4000";

// Envia { modeloId, tipoTarefa, prompt } ao modelo e devolve a resposta
// { modeloId, resposta, tokensInput, tokensOutput, latenciaMs, terminadoEm }.
// Deve tratar os erros do serviço (4xx: pedido recusado; serviço indisponível).
async function chamarModelo({ modeloId, tipoTarefa, prompt }) {
  // TODO
  throw new Error("chamarModelo ainda não foi implementada");
}

module.exports = { chamarModelo };
