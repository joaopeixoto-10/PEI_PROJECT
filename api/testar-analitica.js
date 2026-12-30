// Testa os endpoints analíticos Q1 a Q10 (com a API a correr noutra janela): node testar-analitica.js
// Compara cada resposta com totais calculados à parte, diretamente na prata_solicitacoes. Só faz leituras.
require("dotenv").config({ quiet: true });
const { MongoClient } = require("mongodb");

const API = `http://localhost:${process.env.PORT || 3000}/estatisticas/`;
let falhas = 0;

function conferir(descricao, atual, esperado, margem = 0) {
  const ok = typeof esperado === "number" ? Math.abs(atual - esperado) <= margem : atual === esperado;
  if (!ok) falhas++;
  console.log(`${ok ? "OK   " : "FALHA"} ${descricao} | ${atual} / ${esperado}`);
}

async function pedir(caminho, codigo = 200) {
  const r = await fetch(API + caminho);
  if (r.status !== codigo) conferir(`código HTTP de ${caminho}`, r.status, codigo);
  return r.json();
}

const soma = (lista, campo) => lista.reduce((total, linha) => total + linha[campo], 0);

(async () => {
  const cliente = await MongoClient.connect(process.env.MONGODB_URI);
  const prata = cliente.db(process.env.DB_NAME).collection("prata_solicitacoes");
  const contar = (filtro) => prata.countDocuments(filtro);
  const somar = async (filtro, expressao) => {
    const [r] = await prata.aggregate([{ $match: filtro }, { $group: { _id: null, total: { $sum: expressao } } }]).toArray();
    return r ? r.total : 0;
  };
  const tokens = { $add: ["$consumo.tokensEntrada", "$consumo.tokensSaida"] };
  const aceite = { "veredicto.desfecho": { $in: ["aceite", "aceite_com_alteracoes"] } };
  const marco = { "tempo.dia": { $gte: "2026-03-01", $lt: "2026-04-01" } };

  try {
    const q1 = await pedir("consumo-equipas");
    conferir("Q1 tokens de todas as equipas", soma(q1, "tokens"), await somar({}, tokens));
    conferir("Q1 custo de todas as equipas", soma(q1, "custoEUR"), await somar({}, "$consumo.custoEUR"), 0.0001 * q1.length);
    conferir("Q1 alerta coerente com a percentagem", q1.every(l => l.acima80 === (l.percentagemOrcamento > 80)), true);

    const q2 = await pedir("distribuicao-pedidos?desde=2026-03-01&ate=2026-04-01");
    const pedidosMarco = await contar(marco);
    conferir("Q2 total de março", q2.total, pedidosMarco);
    for (const parte of ["porTipoTarefa", "porLinguagem", "porProjeto", "combinado"]) {
      conferir(`Q2 ${parte} soma o total`, soma(q2[parte], "pedidos"), pedidosMarco);
    }

    const q3 = await pedir("taxa-aceitacao");
    for (const parte of ["porModelo", "porTipoTarefa", "porModeloETipoTarefa"]) {
      conferir(`Q3 ${parte} avaliados`, soma(q3[parte], "avaliados"), await contar({ veredicto: { $ne: null } }));
    }
    conferir("Q3 aceites", soma(q3.porModelo, "aceites") + soma(q3.porModelo, "aceitesComAlteracoes"), await contar(aceite));

    const q4 = await pedir("custo-resposta-aceite");
    conferir("Q4 respostas aceites", soma(q4.flatMap(t => t.modelos), "respostasAceites"), await contar(aceite));
    conferir("Q4 o mais eficiente é o que tem menor custo por resposta aceite",
      q4.every(t => t.modelos.find(m => m.modelo === t.maisEficiente).custoPorRespostaAceiteEUR
        === Math.min(...t.modelos.map(m => m.custoPorRespostaAceiteEUR))), true);

    const q5 = await pedir("top-programadores?desde=2026-03-01&ate=2026-04-01");
    conferir("Q5 devolve 10 programadores", q5.length, 10);
    conferir("Q5 tokens do primeiro", q5[0].tokens, await somar({ ...marco, "programador.id": q5[0].programador }, tokens));
    conferir("Q5 por ordem decrescente", q5.every((l, i) => i === 0 || l.tokens <= q5[i - 1].tokens), true);
    const q5custo = await pedir("top-programadores?ordenar=custo");
    conferir("Q5 ordenado por custo", q5custo.every((l, i) => i === 0 || l.custoEUR <= q5custo[i - 1].custoEUR), true);

    const q6 = await pedir("pedidos-rejeitados");
    const rejeitados = await contar({ estado: "rejeitado" });
    conferir("Q6 por motivo", soma(q6.porMotivo, "pedidos"), rejeitados);
    conferir("Q6 por motivo, equipa e semana", soma(q6.porMotivoEquipaESemana, "pedidos"), rejeitados);

    const q7 = await pedir("evolucao-horaria");
    conferir("Q7 pedidos de todas as horas", soma(q7, "pedidos"), await contar({}));
    conferir("Q7 três horas de maior procura", q7.filter(l => l.maiorProcura).length, Math.min(3, q7.length));

    const q8 = await pedir("testes-que-passam");
    conferir("Q8 testes gerados por linguagem", soma(q8.porLinguagem, "testesGerados"), await somar({}, "$veredicto.testes.gerados"));
    conferir("Q8 testes que passaram por modelo", soma(q8.porModelo, "testesPassaram"), await somar({}, "$veredicto.testes.passaram"));

    const q9 = await pedir("peso-cache");
    conferir("Q9 pedidos da cache", soma(q9, "daCache"), await contar({ estado: "cache" }));

    const q10 = await pedir("comparacao-templates");
    conferir("Q10 pedidos das versões", soma(q10.flatMap(t => t.versoes), "pedidos"), await contar({ missao: { $ne: null } }));

    conferir("Q9 poupança com e sem estimativa", q9.every(l => l.semEstimativa <= l.daCache), true);

    const estados = await pedir("estados");
    conferir("Estados, total de pedidos", soma(estados, "pedidos"), await contar({}));

    // Parâmetros errados: têm de dar 400, em vez de uma resposta com todos os dados
    for (const caminho of ["consumo-equipas?mes=2026-13", "distribuicao-pedidos?desde=2026-02-31",
      "top-programadores?desde=2026-05-01&ate=2026-04-01", "top-programadores?ordenar=nome", "peso-cache?mês=2026-01",
      "pedidos-rejeitados?motivo=orcamento_esgotad", "estados?desdee=2026-01-01"]) {
      conferir(`400 em ${caminho}`, (await pedir(caminho, 400)).erro, "parametros_invalidos");
    }
  } finally {
    await cliente.close();
  }
  console.log(falhas ? `\n${falhas} verificações falharam.` : "\nTodas as verificações passaram.");
  process.exitCode = falhas ? 1 : 0;
})();
