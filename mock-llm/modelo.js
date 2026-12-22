// Simulação de um modelo de linguagem (não chama nenhum serviço externo).
// A resposta, os tokens e a latência são calculados de forma determinística a partir do pedido:
// o mesmo pedido dá sempre o mesmo resultado.

const MODELOS = {                       // como em modelos.csv: latência média (ms) e contexto máximo (tokens)
  M1: { nome: "nc-mini",          latencia: 350,  contexto: 128000 },
  M2: { nome: "nc-standard",      latencia: 900,  contexto: 200000 },
  M3: { nome: "nc-pro",           latencia: 2200, contexto: 200000 },
  M4: { nome: "codeforge-tests",  latencia: 1100, contexto: 64000 },
  M5: { nome: "local-coder",      latencia: 1600, contexto: 32000 }
};

const SAIDA_MEDIA = { correcao: 900, refatorizacao: 1500, testes: 2200, explicacao: 1100, seguranca: 1300 };

const RESPOSTAS = {
  correcao: "Causa provável identificada. Proposta de correção com o código alterado e a explicação da alteração.",
  refatorizacao: "Versão refatorizada do código, com as funções separadas e os nomes revistos.",
  testes: "Conjunto de testes unitários gerados, com os casos de sucesso e de erro.",
  explicacao: "Explicação do funcionamento do código, passo a passo, e documentação das funções públicas.",
  seguranca: "Relatório de revisão de segurança com as vulnerabilidades encontradas e as correções sugeridas."
};

class ErroModelo extends Error {
  constructor(status, codigo, mensagem) { super(mensagem); this.status = status; this.codigo = codigo; }
}

// número pseudoaleatório entre 0 e 1, sempre igual para o mesmo texto
function hash01(texto) {
  let h = 2166136261;
  for (const c of texto) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

async function gerar({ modeloId, tipoTarefa, prompt }) {
  if (typeof prompt !== "string" || prompt.trim() === "")
    throw new ErroModelo(400, "prompt_invalido", "O campo prompt é obrigatório e tem de ser texto");
  const modelo = MODELOS[modeloId];
  if (!modelo) throw new ErroModelo(404, "modelo_desconhecido", `Modelo desconhecido: ${modeloId}`);
  if (!SAIDA_MEDIA[tipoTarefa]) throw new ErroModelo(400, "tarefa_desconhecida", `Tipo de tarefa desconhecido: ${tipoTarefa}`);

  const tokensInput = Math.ceil(prompt.length / 4);               // aproximação habitual: ~4 caracteres por token
  if (tokensInput > modelo.contexto)
    throw new ErroModelo(413, "contexto_excedido", `O pedido (${tokensInput} tokens) excede o contexto do modelo (${modelo.contexto})`);

  const r = hash01(modeloId + tipoTarefa + prompt);
  const tokensOutput = Math.round(SAIDA_MEDIA[tipoTarefa] * (0.6 + 0.8 * r));
  const latenciaMs = Math.round(modelo.latencia * (0.5 + tokensOutput / 1500) * (0.8 + 0.4 * r));

  await new Promise(resolve => setTimeout(resolve, Math.min(latenciaMs, 3000)));   // simula a espera

  return { modeloId, resposta: `[${modeloId}] ${RESPOSTAS[tipoTarefa]}`, tokensInput, tokensOutput, latenciaMs,
           terminadoEm: new Date().toISOString() };
}

const listarModelos = () => Object.entries(MODELOS).map(([id, m]) => ({ id, nome: m.nome, contextoMaxTokens: m.contexto }));

module.exports = { gerar, listarModelos, ErroModelo };
