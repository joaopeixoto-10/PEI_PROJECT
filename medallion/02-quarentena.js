// Farol | Validação do histórico CSV, antes da Prata.
// Em mongosh, a partir da raiz: load("medallion/02-quarentena.js")
// A Bronze e a landing são apenas lidas. Uma linha pode ter vários problemas.
(() => {
    const pedidos = db.getCollection("bronze_pedidos");
    const referencias = (colecao, campo) => {
        const ids = db.getCollection(colecao).distinct(campo);
        if (!ids.length) throw new Error("Falta a coleção de referência " + colecao);
        return ids;
    };
    const utilizadores = referencias("bronze_programadores", "userId");
    const projetos = referencias("bronze_projetos", "projetoId");
    const modelos = referencias("bronze_modelos", "modeloId");
    const linguagens = ["java","typescript","javascript","python","kotlin","swift",
                        "csharp","sql","bash","yaml","css"];
    const missoes = ["correcao","refatorizacao","testes","explicacao","seguranca"];

    // Expressões MongoDB. Campos vazios não são automaticamente zeros.
    const inteiro = campo => ({ $convert: {input: campo, to: "int", onError: null, onNull: null} });
    const data = { $dateFromString: {
        dateString: "$dataHora", format: "%Y-%m-%dT%H:%M:%S", timezone: "UTC", onError: {
            $dateFromString: { dateString: "$dataHora", format: "%d/%m/%Y %H:%M",
                               timezone: "UTC", onError: null, onNull: null }
        }, onNull: null
    }};
    const fora = (campo, lista) => ({ $not: [{ $in: [campo, lista] }] });
    const erro = (condicao, motivo) => ({ $cond: [condicao, [motivo], []] });
    const emBranco = campo => ({ $eq: [{ $ifNull: [campo, ""] }, ""] });
    const invalido = campo => ({ $or: [{ $eq: [campo, null] }, { $lt: [campo, 0] }] });
    const missao = { $switch: {
        branches: [
            {case: {$eq: ["$tipoTarefa", "Correção"]}, then: "correcao"},
            {case: {$eq: ["$tipoTarefa", "refactor"]}, then: "refatorizacao"}
        ], default: {$toLower: "$tipoTarefa"}
    }};
    const comResposta = { $in: ["$estado", ["respondido","cache"]] };
    const motivos = ["modelo_nao_autorizado","dados_confidenciais","xsd_invalido","orcamento_esgotado"];

    // Manter só os campos necessários ao cruzamento. A linha original será recuperada por _id.
    const prepararPedidos = [
        { $set: { instante: data, missao, entrada: inteiro("$tokensInput"),
                  saida: inteiro("$tokensOutput"), latencia: inteiro("$latenciaMs") } },
        { $project: {
            pedidoId: 1, origem: { $literal: "bronze_pedidos" }, linha: "$_ingestao.linha",
            ordem: { $literal: 0 }, instante: 1, missao: 1, estado: 1,
            problemas: { $concatArrays: [
                erro(emBranco("$pedidoId"), "pedido_sem_id"),
                erro({$eq: ["$instante",null]}, "data_invalida"),
                erro(emBranco("$userId"), "utilizador_ausente"),
                erro({$and: [{$not: [emBranco("$userId")]}, fora("$userId",utilizadores)]}, "utilizador_desconhecido"),
                erro(fora("$projetoId",projetos), "projeto_desconhecido"),
                erro(fora("$modeloId",modelos), "modelo_desconhecido"),
                erro(fora("$missao",missoes), "missao_invalida"),
                erro(fora({$toLower:"$linguagem"},linguagens), "linguagem_invalida"),
                erro(fora("$templateVersao",["1","2"]), "versao_desconhecida"),
                erro(fora("$estado",["respondido","cache","rejeitado"]), "estado_invalido"),
                erro({$and: [comResposta, invalido("$entrada")]}, "tokens_entrada_invalidos"),
                erro({$and: [comResposta, {$eq:["$saida",null]}]}, "tokens_saida_invalidos"),
                erro({$and: [comResposta, {$ne:["$saida",null]}, {$lt:["$saida",0]}]}, "tokens_saida_negativos"),
                erro({$and: [comResposta, invalido("$latencia")]}, "latencia_invalida"),
                erro({$and: [{$eq:["$estado","cache"]}, {$or:[{$ne:["$entrada",0]},{$ne:["$saida",0]}]}]}, "cache_com_consumo"),
                erro({$and: [{$eq:["$estado","rejeitado"]},fora("$motivoRejeicao",motivos)]}, "motivo_invalido"),
                erro({$and: [comResposta, {$not:[emBranco("$motivoRejeicao")]}]}, "motivo_inesperado")
            ] }
        } }
    ];
    const prepararAvaliacoes = [
        { $project: {
            pedidoId: 1, origem: { $literal: "bronze_avaliacoes" }, linha: "$_ingestao.linha",
            ordem: { $literal: 1 }, instante: data, resultado: 1,
            gerados: inteiro("$testesGerados"), passaram: inteiro("$testesPassaram"),
            temBalanco: {$or: [{$not:[emBranco("$testesGerados")]},{$not:[emBranco("$testesPassaram")]}]}
        } }
    ];

    const temPedido = {$eq:["$pedido.ordem",0]};
    const eTestes = {$eq:["$pedido.missao","testes"]};
    const problemasAvaliacao = { $concatArrays: [
        erro({$not:[temPedido]}, "pedido_inexistente"),
        erro({$and:[temPedido,{$gt:[{$size:{$ifNull:["$pedido.problemas",[]]}},0]}]}, "pedido_em_quarentena"),
        erro({$eq:["$pedido.estado","rejeitado"]}, "pedido_rejeitado"),
        erro({$eq:["$linha.instante",null]}, "data_invalida"),
        erro({$and:[temPedido, {$ne:["$linha.instante",null]}, {$lt:["$linha.instante","$pedido.instante"]}]}, "avaliacao_anterior"),
        erro(fora("$linha.resultado",["aceite","aceite_com_alteracoes","rejeitado"]), "resultado_invalido"),
        erro({$and:[temPedido,eTestes,{$not:["$linha.temBalanco"]}]}, "balanco_em_falta"),
        erro({$and:[temPedido,{$not:[eTestes]},"$linha.temBalanco"]}, "balanco_fora_de_testes"),
        erro({$and:["$linha.temBalanco",{$or:[invalido("$linha.gerados"),invalido("$linha.passaram")]}]}, "balanco_invalido"),
        erro({$and:[{$ne:["$linha.gerados",null]},{$gt:["$linha.passaram","$linha.gerados"]}]}, "passaram_mais_que_gerados")
    ]};

    // Para cada pedidoId, escolher o pedido com menor número de linha no CSV.
    // As cópias repetidas do lote fornecido são idênticas. Não duplicar os veredictos.
    const pipeline = [
        ...prepararPedidos,
        { $unionWith: { coll: "bronze_avaliacoes", pipeline: prepararAvaliacoes } },
        { $group: {
            _id: "$pedidoId",
            pedido: { $top: { sortBy: {ordem:1, linha:1}, output: "$$ROOT" } },
            linha: { $push: "$$ROOT" }
        } },
        { $unwind: "$linha" },
        { $project: {
            _id: "$linha._id", colecaoOrigem: "$linha.origem",
            problemas: { $cond: [
                { $eq: ["$linha.ordem",0] },
                { $concatArrays: ["$linha.problemas", erro({$ne:["$linha._id","$pedido._id"]},"pedido_duplicado")] },
                problemasAvaliacao
            ] }
        } },
        { $match: { "problemas.0": { $exists: true } } },
        { $lookup: { from:"bronze_pedidos", localField:"_id", foreignField:"_id", as:"p" } },
        { $lookup: { from:"bronze_avaliacoes", localField:"_id", foreignField:"_id", as:"a" } },
        { $project: {
            colecaoOrigem:1, problemas:1, detetadoEm:"$$NOW",
            registo: { $arrayElemAt: [{$concatArrays:["$p","$a"]},0] }
        } }
    ];

    const contar = nome => db.getCollection(nome).countDocuments({});
    const np = contar("bronze_pedidos"), na = contar("bronze_avaliacoes");
    if (!np || !na) throw new Error("Falta executar a carga Bronze.");
    const destino = "quarentena_registos";
    // Carga única dos CSV. O _id inclui ficheiro e linha. Preservar a data da primeira deteção.
    pedidos.aggregate([...pipeline, { $merge: {
        into: destino, on: "_id", whenMatched: "keepExisting", whenNotMatched: "insert"
    }}]).toArray();
    const q = db.getCollection(destino);
    const qp = q.countDocuments({colecaoOrigem:"bronze_pedidos"});
    const qa = q.countDocuments({colecaoOrigem:"bronze_avaliacoes"});
    print("Pedidos em quarentena: " + qp + " | elegíveis: " + (np-qp));
    print("Avaliações em quarentena: " + qa + " | elegíveis: " + (na-qa));
    print("Total em quarentena (CSV): " + (qp+qa));
})();
