// Farol | Pessoa B | Carga inicial das coleções Bronze.
// Em mongosh, na raiz do projeto, selecionar a base e executar:
// load("medallion/01-bronze.js")
// Pré-requisito: 00-importacao.ps1 já carregou os sete CSV em landing_csv.
(() => {
    const fontes = [
        ["equipas.csv", "bronze_equipas"],
        ["modelos.csv", "bronze_modelos"],
        ["utilizadores.csv", "bronze_programadores"],
        ["projetos.csv", "bronze_projetos"],
        ["templates.csv", "bronze_templates"],
        ["pedidos.csv", "bronze_pedidos"],
        ["avaliacoes.csv", "bronze_avaliacoes"]
    ];

    const entrada = db.getCollection("landing_csv");
    const resumo = entrada.aggregate([
        { $group: { _id: "$ficheiro", n: { $sum: 1 } } }
    ]).toArray();
    const totais = new Map(resumo.map(r => [r._id, Number(r.n)]));
    if (totais.size !== fontes.length || fontes.some(([f]) => !totais.get(f))) {
        throw new Error("Verifica a base selecionada e os sete CSV em landing_csv.");
    }

    // _id identifica a linha de origem, mesmo quando pedidoId se repete.
    // Não limpar nem converter dados na Bronze. A primeira data de ingestão é preservada.
    function carregar(ficheiro, destino) {
        entrada.aggregate([
            { $match: { ficheiro } },
            { $replaceWith: { $mergeObjects: [
                "$dados",
                {
                    _id: "$_id",
                    _ingestao: { ficheiro: "$ficheiro", linha: "$linha", carregadoEm: "$$NOW",
                        execucaoCarga: "$execucaoCarga", execucao: {$literal: globalThis.farolAtividade?.id || null} }
                }
            ] } },
            { $merge: {
                into: destino, on: "_id",
                whenMatched: "keepExisting", whenNotMatched: "insert"
            } }
        ]).toArray();
    }

    // Comparar os pares campo/valor com a origem, independentemente da ordem das chaves.
    function verificar(ficheiro, destino) {
        const [r] = db.getCollection(destino).aggregate([
            { $project: {
                _ingestao: 1,
                campos: { $filter: {
                    input: { $objectToArray: "$$ROOT" }, as: "par",
                    cond: { $not: [{ $in: ["$$par.k", ["_id", "_ingestao"]] }] }
                } }
            } },
            { $lookup: {
                from: "landing_csv", localField: "_id", foreignField: "_id", as: "origem"
            } },
            { $set: { origem: { $arrayElemAt: ["$origem", 0] } } },
            { $project: {
                valido: { $and: [
                    { $eq: ["$origem.ficheiro", ficheiro] },
                    { $eq: ["$_ingestao.ficheiro", ficheiro] },
                    { $eq: ["$_ingestao.linha", "$origem.linha"] },
                    { $eq: [{ $type: "$_ingestao.carregadoEm" }, "date"] },
                    { $setEquals: [
                        "$campos", { $objectToArray: { $ifNull: ["$origem.dados", {}] } }
                    ] }
                ] }
            } },
            { $group: {
                _id: null, total: { $sum: 1 },
                divergencias: { $sum: { $cond: ["$valido", 0, 1] } }
            } }
        ]).toArray();
        if (!r || Number(r.total) !== totais.get(ficheiro) || Number(r.divergencias) !== 0) {
            throw new Error(destino + ": divergência face a landing_csv. Verificar a origem antes de corrigir.");
        }
        print(destino + ": " + r.total + " registos, 0 divergências");
        return Number(r.total);
    }

    let total = 0;
    for (const [ficheiro, destino] of fontes) {
        carregar(ficheiro, destino);
        total += verificar(ficheiro, destino);
    }
    print("Bronze validada: " + total + " registos em " + fontes.length + " coleções.");
})();
