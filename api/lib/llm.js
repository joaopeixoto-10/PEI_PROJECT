// Comunicação com o serviço que simula o modelo (mock-llm), através de HTTP.
// Interface do serviço e exemplos de invocação: ../mock-llm/LEIAME.md e ../mock-llm/exemplos/
const LLM_URL = process.env.LLM_URL || "http://localhost:4000";

// Envia { modeloId, tipoTarefa, prompt } ao modelo e devolve a resposta
// { modeloId, resposta, tokensInput, tokensOutput, latenciaMs, terminadoEm }.
// Deve tratar os erros do serviço (4xx: pedido recusado; serviço indisponível).
async function chamarModelo({ modeloId, tipoTarefa, prompt }) {
  let resposta;
  try {
    resposta = await fetch(`${LLM_URL}/v1/respostas`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modeloId, tipoTarefa, prompt })
    });
  } catch (e) {
    // o mock não está a correr (ou o endereço está errado)
    return { ok: false, estado: 503, erro: "modelo_indisponivel", mensagem: `Sem ligação ao modelo em ${LLM_URL}` };
  }

  const dados = await resposta.json();
  if (!resposta.ok) {
    // 400, 404 ou 413: o modelo recusou o pedido
    return { ok: false, estado: resposta.status, erro: dados.erro, mensagem: dados.mensagem };
  }
  return { ok: true, ...dados };
}

module.exports = { chamarModelo };
