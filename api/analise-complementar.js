// Reproduz as verificações citadas nas secções 5.4 e 6 do relatório: node analise-complementar.js
// Só faz leituras. Não precisa da API a correr, só da ligação ao MongoDB no .env.
require("dotenv").config({ quiet: true });
const { MongoClient } = require("mongodb");
const pipelineQ2 = require("./pipelines/q02-distribuicao-pedidos.json");
const pipelineQ5 = require("./pipelines/q05-top-programadores.json");

const avaliado = { $ne: ["$veredicto", null] };
const aceite = { $in: ["$veredicto.desfecho", ["aceite", "aceite_com_alteracoes"]] };
const respondido = { $eq: ["$estado", "respondido"] };
const tokens = { $add: ["$consumo.tokensEntrada", "$consumo.tokensSaida"] };
const contarSe = (condicao) => ({ $sum: { $cond: [condicao, 1, 0] } });
const pct = (parte, total) => (100 * parte / total).toFixed(1) + "%";

(async () => {
  const cliente = await MongoClient.connect(process.env.MONGODB_URI);
  const bd = cliente.db(process.env.DB_NAME);
  const prata = bd.collection("prata_solicitacoes");
  const correr = (pipeline) => prata.aggregate(pipeline).toArray();

  try {
    console.log("1. Q6: rejeições por orçamento esgotado");
    const [esgotado] = await correr([
      { $match: { motivoRejeicao: "orcamento_esgotado" } },
      { $group: { _id: null, pedidos: { $sum: 1 }, primeiroDia: { $min: { $dayOfMonth: "$instante" } }, equipas: { $addToSet: "$equipa.id" } } }
    ]);
    console.log(`   ${esgotado.pedidos} pedidos, a partir do dia ${esgotado.primeiroDia} do mês, equipas ${esgotado.equipas.sort().join(", ")}`);

    console.log("\n2. Q4: respostas sem avaliação e ordem dos modelos contando só o custo das avaliadas");
    const [respostas] = await correr([
      { $match: { estado: { $in: ["respondido", "cache"] } } },
      { $group: { _id: null, total: { $sum: 1 }, avaliadas: contarSe(avaliado) } }
    ]);
    console.log(`   sem avaliação: ${pct(respostas.total - respostas.avaliadas, respostas.total)}`);
    const ordem = await correr([
      { $match: { veredicto: { $ne: null } } },
      { $group: { _id: { tarefa: "$missao", modelo: "$modelo.id" }, custo: { $sum: "$consumo.custoEUR" }, aceites: contarSe(aceite) } },
      { $match: { aceites: { $gt: 0 } } },
      { $set: { porAceite: { $divide: ["$custo", "$aceites"] } } },
      { $sort: { "_id.tarefa": 1, porAceite: 1, "_id.modelo": 1 } },
      { $group: { _id: "$_id.tarefa", modelos: { $push: "$_id.modelo" } } },
      { $sort: { _id: 1 } }
    ]);
    for (const t of ordem) console.log(`   ${t._id}: ${t.modelos.join(" < ")}`);

    console.log("\n3. Q10: versões do template só entre abril e junho de 2026");
    const versoes = (filtro) => correr([
      { $match: { missao: { $ne: null }, ...filtro } },
      { $group: { _id: { tarefa: "$missao", versao: "$templateVersao" }, pedidos: { $sum: 1 }, respondidos: contarSe(respondido),
          tokens: { $sum: tokens }, avaliados: contarSe(avaliado), aceites: contarSe(aceite) } },
      { $sort: { _id: 1 } }
    ]);
    for (const v of await versoes({ "tempo.dia": { $gte: "2026-04-01", $lt: "2026-07-01" } })) {
      console.log(`   ${v._id.tarefa} v${v._id.versao}: ${Math.round(v.tokens / v.pedidos)} tokens por pedido, aceitação ${pct(v.aceites, v.avaliados)}`);
    }
    console.log("   redução de tokens contando só os pedidos respondidos pelo modelo (todo o período):");
    const todas = await versoes({ "tempo.dia": { $lt: "2026-07-01" } });
    for (const v2 of todas.filter(v => v._id.versao === 2)) {
      const v1 = todas.find(v => v._id.tarefa === v2._id.tarefa && v._id.versao === 1);
      console.log(`   ${v2._id.tarefa}: ${pct(1 - (v2.tokens / v2.respondidos) / (v1.tokens / v1.respondidos), 1)}`);
    }

    console.log("\n4. Plano de execução da Q2 e da Q5, de 8 a 14 de janeiro de 2026");
    const semana = { $match: { "_id.dia": { $gte: "2026-01-08", $lt: "2026-01-15" } } };
    // $natural obriga a ler a coleção inteira; sem hint, o MongoDB escolhe o índice
    for (const [nome, colecao, pipeline] of [["Q2", "ouro_procura_diaria", pipelineQ2], ["Q5", "ouro_consumo_programador_dia", pipelineQ5]]) {
      for (const [modo, opcoes] of [["sem índice", { hint: { $natural: 1 } }], ["com índice", {}]]) {
        const plano = await bd.collection(colecao).aggregate([semana, ...pipeline], opcoes).explain("executionStats");
        const { queryPlanner, executionStats } = plano.stages ? plano.stages[0].$cursor : plano;
        const indice = /"indexName":"([^"]+)"/.exec(JSON.stringify(queryPlanner.winningPlan));
        console.log(`   ${nome} ${modo}: ${indice ? "IXSCAN " + indice[1] : "COLLSCAN"}, ${executionStats.totalDocsExamined} documentos examinados`);
      }
    }
  } finally {
    await cliente.close();
  }
})();
