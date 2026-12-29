// Farol | Pessoa B | executar em mongosh sobre a base pei, depois da Prata.
// A gravação é feita pelo lote, com referência à execução da Prata.
(() => {
    const prata = db.getCollection("prata_solicitacoes");
    const atividade = globalThis.farolAtividade;
    const gravar = atividade && atividade.script === "medallion/03-ouro.js" &&
        process.env.PEI_GRAVAR_OURO === "1" && process.env.PEI_PREVER !== "1";
    print(gravar ? "OURO | gravacao" : "OURO | previsao sem escrita");

    // Expressões reutilizadas dentro do $group. $sum ignora os consumos nulos.
    const tokens = { $add: ["$consumo.tokensEntrada", "$consumo.tokensSaida"] };
    const contarSe = condicao => ({ $sum: { $cond: [condicao, 1, 0] } });
    const avaliado = { $ne: [{ $ifNull: ["$veredicto", null] }, null] };
    const aceite = { $eq: ["$veredicto.desfecho", "aceite"] };
    const alterado = { $eq: ["$veredicto.desfecho", "aceite_com_alteracoes"] };
    const cache = { $eq: ["$estado", "cache"] };
    const comLatencia = { $isNumber: "$consumo.latenciaMs" };

    // 1. Q1 | A chave composta cria um grupo por equipa e mês.
    // O orçamento é uma referência fixa do projeto. Consultá-lo só após agrupar.
    const saldo = [
        { $group: {
            _id: { equipa: "$equipa.id", mes: "$tempo.mes" },
            tokens: { $sum: tokens }, custoEUR: { $sum: "$consumo.custoEUR" }
        } },
        { $lookup: {
            from: "op_equipas", localField: "_id.equipa", foreignField: "_id", as: "dados"
        } },
        { $project: {
            tokens: 1, custoEUR: 1,
            orcamentoEUR: { $ifNull: [{ $first: "$dados.orcamentoMensalEUR" }, null] }
        } },
        { $set: { percentagemOrcamento: { $cond: [
            { $gt: ["$orcamentoEUR", 0] },
            { $multiply: [100, { $divide: ["$custoEUR", "$orcamentoEUR"] }] }, null
        ] } } },
        { $set: { acima80: { $cond: [
            { $isNumber: "$percentagemOrcamento" }, { $gt: ["$percentagemOrcamento", 80] }, null
        ] } } }
    ];

    // 2. Q2 | Cada pedido conta uma vez, incluindo cache e rejeições.
    const diaria = [
        { $group: {
            _id: { dia: "$tempo.dia", missao: "$missao", linguagem: "$linguagem", projeto: "$projeto.id" },
            pedidos: { $sum: 1 }
        } }
    ];

    // 3. Q3, Q4 e Q8 | Separar os dois tipos de aceitação para a API os poder somar.
    const desempenho = [
        { $group: {
            _id: { modelo: "$modelo.id", missao: "$missao", linguagem: "$linguagem", mes: "$tempo.mes" },
            avaliados: contarSe(avaliado), aceites: contarSe(aceite),
            aceitesComAlteracoes: contarSe(alterado),
            custoEUR: { $sum: "$consumo.custoEUR" },
            testesGerados: { $sum: "$veredicto.testes.gerados" },
            testesPassaram: { $sum: "$veredicto.testes.passaram" }
        } }
    ];

    // 4. Q5 | Sem autor não há programador a classificar. Usar o último perfil do dia.
    const programadores = [
        { $match: { "programador.id": { $ne: null } } },
        { $group: {
            _id: { programador: "$programador.id", dia: "$tempo.dia" },
            tokens: { $sum: tokens }, custoEUR: { $sum: "$consumo.custoEUR" },
            autor: { $top: { sortBy: { instante: -1, _id: -1 },
                output: { equipa: "$equipa.id", perfil: "$programador.perfil" } } }
        } },
        { $project: { tokens: 1, custoEUR: 1, equipa: "$autor.equipa", perfil: "$autor.perfil" } }
    ];

    // Q6 e Q9 | Uma tabela pequena de referências, apenas com respostas do modelo.
    // As médias são calculadas no MongoDB. O mongosh reutiliza o resultado nas duas pipelines.
    const medias = prata.aggregate([
        { $match: { estado: "respondido" } },
        { $group: {
            _id: { modelo: "$modelo.id", missao: "$missao" },
            tokens: { $avg: tokens }, custoEUR: { $avg: "$consumo.custoEUR" }
        } }
    ]).toArray();

    // $filter escolhe a linha correspondente. O $group garante que há no máximo uma.
    const estimativa = { $first: { $filter: {
        input: { $literal: medias }, as: "m",
        cond: { $and: [
            { $eq: ["$$m._id.modelo", "$modelo.id"] },
            { $eq: ["$$m._id.missao", "$missao"] }
        ] }
    } } };
    const semBase = { $not: [{ $isNumber: "$estimativa.tokens" }] };

    // 5. Q6 | Contar todas as rejeições. Só estimar poupança antes da chamada.
    // Em erro_modelo houve uma tentativa. Motivos desconhecidos ficam sem estimativa.
    const semChamada = { $in: ["$motivoRejeicao", [
        "xsd_invalido", "modelo_nao_autorizado", "dados_confidenciais", "orcamento_esgotado"
    ]] };
    const rejeicoes = [
        { $match: { estado: "rejeitado" } },
        { $set: { estimativa: { $cond: [semChamada, estimativa, null] } } },
        { $group: {
            _id: { motivo: "$motivoRejeicao", equipa: "$equipa.id", semanaIso: "$tempo.semanaIso" },
            pedidos: { $sum: 1 }, semEstimativa: contarSe(semBase),
            tokensEvitadosEstimados: { $sum: "$estimativa.tokens" },
            custoEvitadoEUR: { $sum: "$estimativa.custoEUR" }
        } }
    ];

    // 6. Q7 | A média de latência usa só medições reais, incluindo as da cache.
    const horaria = [
        { $group: {
            _id: { dia: "$tempo.dia", hora: "$tempo.hora" },
            pedidos: { $sum: 1 }, somaLatenciaMs: { $sum: "$consumo.latenciaMs" },
            respondidos: contarSe(comLatencia)
        } }
    ];

    // 7. Q9 | O denominador inclui todos os pedidos. Apenas a cache gera poupança aqui.
    const caches = [
        { $set: { estimativa: { $cond: [cache, estimativa, null] } } },
        { $group: {
            _id: "$tempo.mes", pedidos: { $sum: 1 }, daCache: contarSe(cache),
            tokensPoupados: { $sum: "$estimativa.tokens" },
            custoPoupadoEUR: { $sum: "$estimativa.custoEUR" },
            semEstimativa: contarSe({ $and: [cache, semBase] })
        } }
    ];

    // 8. Q10 | Guardar numeradores e denominadores para combinar períodos corretamente.
    const templates = [
        { $group: {
            _id: { missao: "$missao", templateVersao: "$templateVersao" },
            pedidos: { $sum: 1 }, somaTokens: { $sum: tokens },
            avaliados: contarSe(avaliado), aceitesTotal: contarSe({ $or: [aceite, alterado] })
        } }
    ];

    // Conferir os totais diretamente na Prata antes de executar qualquer escrita.
    const [base] = prata.aggregate([{ $group: {
        _id: null, pedidos: { $sum: 1 }, tokens: { $sum: tokens }, custoEUR: { $sum: "$consumo.custoEUR" },
        avaliados: contarSe(avaliado), aceites: contarSe(aceite), aceitesComAlteracoes: contarSe(alterado),
        testesGerados: { $sum: "$veredicto.testes.gerados" }, testesPassaram: { $sum: "$veredicto.testes.passaram" },
        rejeitados: contarSe({ $eq: ["$estado", "rejeitado"] }), daCache: contarSe(cache),
        respondidos: contarSe(comLatencia), somaLatenciaMs: { $sum: "$consumo.latenciaMs" }
    } }]).toArray();
    if (!base) throw new Error("Prata vazia. Confirma a base e executa 02-prata.js.");
    printjson(base);

    const consumo = { tokens: base.tokens, custoEUR: base.custoEUR };
    const volume = { pedidos: base.pedidos };
    const tarefas = [
        ["ouro_saldo_equipa_mes", saldo, consumo],
        ["ouro_procura_diaria", diaria, volume],
        ["ouro_desempenho_modelo", desempenho, {
            avaliados: base.avaliados, aceites: base.aceites, aceitesComAlteracoes: base.aceitesComAlteracoes,
            custoEUR: base.custoEUR, testesGerados: base.testesGerados, testesPassaram: base.testesPassaram
        }],
        ["ouro_consumo_programador_dia", programadores, consumo],
        ["ouro_rejeicoes_semana", rejeicoes, { pedidos: base.rejeitados }],
        ["ouro_procura_horaria", horaria, {
            ...volume, respondidos: base.respondidos, somaLatenciaMs: base.somaLatenciaMs
        }],
        ["ouro_cache_mes", caches, { ...volume, daCache: base.daCache }],
        ["ouro_templates_missao", templates, {
            ...volume, somaTokens: base.tokens, avaliados: base.avaliados,
            aceitesTotal: base.aceites + base.aceitesComAlteracoes
        }]
    ];

    // Cada grupo tem chave determinística. Recalcular a partir da Prata permite
    // incorporar veredictos tardios e recalcular as estimativas quando a amostra muda.
    function verificar(colecao, etapas, nome, esperado) {
        const totais = { _id: null, grupos: { $sum: 1 }, semEstimativa: { $sum: "$semEstimativa" } };
        for (const campo of Object.keys(esperado)) totais[campo] = { $sum: "$" + campo };
        const [r] = colecao.aggregate([...etapas, { $group: totais }]).toArray();
        for (const [campo, valor] of Object.entries(esperado)) {
            const margem = campo === "custoEUR" ? 1e-8 : 0;
            if (Math.abs((r ? r[campo] : 0) - valor) > margem) {
                throw new Error(nome + " | divergencia em " + campo);
            }
        }
        if (r && r.semEstimativa) print(nome + " | sem base para estimar: " + r.semEstimativa);
        return r ? r.grupos : 0;
    }

    const contagens = {};
    for (const [nome, etapas, esperado] of tarefas) {
        contagens[nome] = verificar(prata, etapas, nome, esperado);
        print(nome + " | grupos previstos: " + contagens[nome]);
    }
    if (!gravar) {
        printjson(prata.aggregate([...saldo, { $sort: { "_id.equipa": 1, "_id.mes": 1 } }, { $limit: 1 }]).toArray());
        print("Previsao concluida. Nenhum dado gravado.");
        return;
    }

    for (const [nome, etapas, esperado] of tarefas) {
        prata.aggregate([...etapas,
            { $set: { _prov: {execucao: {$literal: atividade.id}, geradoEm: "$$NOW"} } },
            { $merge: {
            into: nome, on: "_id", whenMatched: "replace", whenNotMatched: "insert"
        } }]).toArray();
        const n = verificar(db.getCollection(nome), [], nome, esperado);
        if (n !== contagens[nome]) throw new Error(nome + " | verificar grupos antigos ou alteracoes na Prata.");
        print(nome + " | grupos confirmados: " + n);
    }
    print("Ouro concluida. Oito colecoes verificadas.");
})();
