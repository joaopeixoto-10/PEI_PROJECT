// Farol | Pessoa B | executar em mongosh depois da Bronze, operacionais e quarentena.
// Executar através de run-all.js. A execução direta apenas mostra a previsão.
(() => {
    const pedidos = db.getCollection("bronze_pedidos");
    const quarentena = db.getCollection("quarentena_registos");
    const destino = "prata_solicitacoes";
    const excluidos = colecao => quarentena.distinct("_id", { 
        colecaoOrigem: colecao });
    const qp = excluidos("bronze_pedidos");
    const qa = excluidos("bronze_avaliacoes");
    const np = pedidos.countDocuments({}) - qp.length;
    const na = db.getCollection("bronze_avaliacoes").countDocuments({}) - qa.length;
    if (!qp.length || !qa.length || np <= 0 || na <= 0) {
        throw new Error("Verifica a Bronze e a quarentena do lote CSV fornecido.");
    }

    // 1. Campos vazios representam valores em falta. Preservar os zeros da cache.
    const inteiro = campo => ({ $convert: {input: campo, to: "int", onError: null, onNull: null} });
    const dataCSV = { $dateFromString: {
        dateString: "$dataHora", format: "%Y-%m-%dT%H:%M:%S", timezone: "UTC",
        onError: { $dateFromString: {
            dateString: "$dataHora", format: "%d/%m/%Y %H:%M", timezone: "UTC"
        } }
    }};
    const missao = { $switch: {
        branches: [
            {case: {$eq: ["$tipoTarefa", "Correção"]}, then: "correcao"},
            {case: {$eq: ["$tipoTarefa", "refactor"]}, then: "refatorizacao"}
        ], default: {$toLower: "$tipoTarefa"}
    }};

    // 2. Excluir pela linha original, antes de agrupar por pedidoId.
    const avaliacoes = [
        { $match: { _id: {$nin: qa} } },
        { $project: {
            _id: "$pedidoId", idAvaliacao: "$_id",
            veredicto: {
                desfecho: "$resultado", avaliadoEm: dataCSV,
                testes: { $cond: [
                    {$eq: ["$testesGerados", ""]}, null,
                    {gerados: inteiro("$testesGerados"), passaram: inteiro("$testesPassaram")}
                ] }
            }
        } }
    ];
    // Uma referência por identificador. Se não existir, manter o pedido.
    function juntar(from, localField, foreignField, as) {
        return [
            { $lookup: {from, localField, foreignField, as} },
            { $set: { [as]: {$first: "$" + as} } }
        ];
    }

    const historico = [
        { $match: { _id: {$nin: qp} } },
        { $project: { _id: "$pedidoId", pedido: "$$ROOT" } },
        { $unionWith: {coll: "bronze_avaliacoes", pipeline: avaliacoes} },
        // Em cada grupo há um pedido e, no máximo, um veredicto válido.
        // $max ignora o campo ausente na outra linha e devolve null se faltar em todas.
        { $group: {
            _id: "$_id", pedido: {$max: "$pedido"}, idAvaliacao: {$max:"$idAvaliacao"}, veredicto: {$max: "$veredicto"}
        } },
        { $match: {pedido: {$ne: null}} },
        { $replaceWith: {$mergeObjects: ["$pedido", {_id: "$_id", idPedido:"$pedido._id", idAvaliacao:"$idAvaliacao", veredicto: "$veredicto"}]} },
        // Usar o perfil, a equipa e os preços do lote histórico.
        ...juntar("bronze_programadores", "userId", "userId", "u"),
        ...juntar("bronze_equipas", "u.equipaId", "equipaId", "e"),
        ...juntar("bronze_projetos", "projetoId", "projetoId", "p"),
        ...juntar("bronze_modelos", "modeloId", "modeloId", "m"),
        { $set: { entrada: inteiro("$tokensInput"), saida: inteiro("$tokensOutput") } },
        { $project: {
            _prov: {pedido: "$idPedido", avaliacao: "$idAvaliacao"},
            origem: {$literal: "csv"}, instante: dataCSV,
            programador: {id: "$userId", perfil: "$u.perfil"},
            equipa: {id: "$u.equipaId", nome: "$e.nome"},
            projeto: {id: "$projetoId", nome: "$p.nome"},
            missao, linguagem: {$toLower: "$linguagem"},
            modelo: {id: "$modeloId", nome: "$m.nome"},
            templateVersao: inteiro("$templateVersao"), estado: 1,
            motivoRejeicao: {$cond: [{$eq: ["$motivoRejeicao", ""]}, null, "$motivoRejeicao"]},
            consumo: {
                tokensEntrada: "$entrada", tokensSaida: "$saida", latenciaMs: inteiro("$latenciaMs"),
                custoEUR: {$divide: [{$add: [
                    {$multiply: ["$entrada", {$toDouble: "$m.precoInputPor1MTokensEUR"}]},
                    {$multiply: ["$saida", {$toDouble: "$m.precoOutputPor1MTokensEUR"}]}
                ]}, 1000000]}
            },
            veredicto: 1, resumo: 1
        } }
    ];

    // 3. API. Conservar as rejeições, incluindo XML inválido sem autoria.
    // Um veredicto aceite pela API pode ter desfecho "rejeitado" pelo programador.
    const ouNulo = campo => ({$ifNull: [campo, null]});
    const api = [
        ...juntar("op_veredictos", "_id", "_id", "v"),
        ...juntar("op_programadores", "conteudo.programador", "_id", "u"),
        ...juntar("op_equipas", "conteudo.equipa", "_id", "e"),
        ...juntar("op_projetos", "conteudo.projeto", "_id", "p"),
        ...juntar("op_modelos", "conteudo.limites.modelo", "_id", "m"),
        { $project: {
            _prov: {pedido: "$_id", avaliacao: {$cond: [{$eq:["$v.aceite",true]}, "$v._id", null]}},
            origem: {$literal: "api"}, instante: "$recebidaEm",
            programador: {id: ouNulo("$conteudo.programador"), perfil: ouNulo("$u.perfil")},
            equipa: {id: ouNulo("$conteudo.equipa"), nome: ouNulo("$e.nome")},
            projeto: {id: ouNulo("$conteudo.projeto"), nome: ouNulo("$p.nome")},
            missao: ouNulo("$conteudo.missao.tipo"),
            linguagem: {$cond: ["$conteudo.linguagem", {$toLower: "$conteudo.linguagem"}, null]},
            modelo: {id: ouNulo("$conteudo.limites.modelo"), nome: ouNulo("$m.nome")},
            templateVersao: ouNulo("$conteudo.templateVersao"), estado: 1,
            motivoRejeicao: ouNulo("$motivoRejeicao"),
            consumo: {
                tokensEntrada: ouNulo("$consumo.tokensEntrada"), tokensSaida: ouNulo("$consumo.tokensSaida"),
                latenciaMs: ouNulo("$consumo.latenciaMs"), custoEUR: ouNulo("$consumo.custoEUR")
            },
            veredicto: {$cond: [
                {$eq: ["$v.aceite", true]},
                {desfecho: "$v.conteudo.desfecho", testes: ouNulo("$v.conteudo.testes"),
                 avaliadoEm: {$convert: {input: "$v.conteudo.avaliadoEm", to: "date",
                                         onError: "$v.recebidoEm", onNull: "$v.recebidoEm"}}},
                null
            ]},
            resumo: ouNulo("$conteudo.resumo")
        } }
    ];

    // 4. Mesmas dimensões temporais para as duas origens, em UTC.
    const formato = format => ({$dateToString: {date: "$instante", format, timezone: "UTC"}});
    const pipeline = [
        ...historico,
        { $unionWith: {coll: "op_solicitacoes", pipeline: api} },
        { $set: { tempo: {
            dia: formato("%Y-%m-%d"), mes: formato("%Y-%m"), semanaIso: formato("%G-W%V"),
            hora: {$hour: "$instante"}, diaSemana: {$isoDayOfWeek: "$instante"}
        } } }
    ];

    // 5. Confirmar a cardinalidade e impedir que uma origem substitua a outra.
    const contarSe = condicao => ({$sum: {$cond: [condicao, 1, 0]}});
    const controlo = [
        { $group: {
            _id: "$origem", pedidos: {$sum: 1}, avaliacoes: contarSe({$ne: ["$veredicto", null]}),
            semReferencia: contarSe({$or: ["$programador.perfil", "$equipa.nome", "$projeto.nome", "$modelo.nome"]
                .map(campo => ({$eq: [ouNulo(campo), null]}))})
        } },
        { $sort: {_id: 1} }
    ];
    const [teste] = pedidos.aggregate([...pipeline, { $facet: {
        totais: controlo,
        repetidos: [{$group: {_id: "$_id", n: {$sum: 1}}}, {$match: {n: {$gt: 1}}}, {$limit: 1}],
        exemplo: [{$match: {_id: "R000684", origem: "csv"}}]
    } }]).toArray();
    printjson(teste.totais);
    const csv = teste.totais.find(t => t._id === "csv");
    if (teste.repetidos.length) throw new Error("Código comum à API e ao CSV: " + teste.repetidos[0]._id);
    if (!csv || csv.pedidos !== np || csv.avaliacoes !== na || csv.semReferencia !== 0) {
        throw new Error("Verifica as referências, os pedidos e as avaliações do histórico.");
    }
    const atividade = globalThis.farolAtividade;
    if (process.env.PEI_PREVER === "1" || !atividade || atividade.script !== "medallion/02-prata.js") {
        printjson(teste.exemplo[0]);
        print("Pré-visualização concluída. Nenhum documento gravado.");
        return;
    }

    // 6. Repetir o lote atualiza também os veredictos que tenham chegado entretanto.
    pedidos.aggregate([...pipeline,
        { $set: { "_prov.execucao": {$literal: atividade.id}, "_prov.geradoEm": "$$NOW" } },
        { $merge: {
        into: destino, on: "_id", whenMatched: "replace", whenNotMatched: "insert"
    }}]).toArray();
    const gravado = db.getCollection(destino).aggregate(controlo).toArray();
    const campos = ["_id", "pedidos", "avaliacoes", "semReferencia"];
    if (gravado.length !== teste.totais.length ||
        gravado.some((d, i) => campos.some(c => d[c] !== teste.totais[i][c]))) {
        throw new Error("Contagens divergentes após a escrita. Verifica as origens e os dados anteriores.");
    }
    print(destino + " | pedidos confirmados: " + gravado.reduce((n, d) => n + d.pedidos, 0));
})();
