// Exemplo de invocação do mock a partir de Node (fetch, incluído no Node 18+).
// Com o mock a correr (npm start na pasta mock-llm), executar: node exemplos/exemplo.js
const MOCK = process.env.LLM_URL || "http://localhost:4000";

async function pedir(corpo) {
  const resposta = await fetch(`${MOCK}/v1/respostas`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo)
  });
  const dados = await resposta.json();
  console.log(`${resposta.status}`, dados);
}

(async () => {
  const modelos = await (await fetch(`${MOCK}/v1/modelos`)).json();
  console.log("Modelos:", modelos.map(m => m.id).join(", "));

  await pedir({ modeloId: "M2", tipoTarefa: "correcao", prompt: "Corrigir NullPointerException no serviço de faturação." });
  await pedir({ modeloId: "M5", tipoTarefa: "seguranca", prompt: "Rever a função login() quanto a injeção de SQL." });
  await pedir({ modeloId: "M9", tipoTarefa: "correcao", prompt: "teste" });     // 404: modelo desconhecido
})();
