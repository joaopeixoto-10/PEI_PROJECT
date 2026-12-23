// Farol | Pessoa B | Carga inicial dos dados de referência da API.
// Na raiz do projeto, em mongosh: load("medallion/01-operacionais.js")
// Executar após 00-importacao.ps1. Não depende da atualização das camadas Medallion.
// A API gere os saldos, a cache, as solicitações e os veredictos.
(() => {
    const origem = db.getCollection("landing_csv");
    const niveis = ["publico", "interno", "confidencial"];

    // Mapeamento dos campos dos CSV para o contrato Farol.
    const fontes = [
        {
            ficheiro: "modelos.csv", destino: "op_modelos",
            campos: {
                _id: "$dados.modeloId",
                nome: "$dados.nome",
                fornecedor: "$dados.fornecedor",
                preco: {
                    entradaPorMilhaoEUR: { $toDouble: "$dados.precoInputPor1MTokensEUR" },
                    saidaPorMilhaoEUR: { $toDouble: "$dados.precoOutputPor1MTokensEUR" }
                },
                contextoMaxTokens: { $toInt: "$dados.contextoMaxTokens" },
                sensibilidadeMax: "$dados.classificacaoMaxDados",
                nivelSensibilidade: { $add: [
                    { $indexOfArray: [niveis, "$dados.classificacaoMaxDados"] }, 1
                ] },
                latenciaMediaMs: { $toInt: "$dados.latenciaMediaMs" }
            }
        },
        {
            ficheiro: "equipas.csv", destino: "op_equipas",
            campos: {
                _id: "$dados.equipaId",
                nome: "$dados.nome",
                departamento: "$dados.departamento",
                orcamentoMensalEUR: { $toDouble: "$dados.orcamentoMensalEUR" },
                modelosAutorizados: { $split: ["$dados.modelosAutorizados", "|"] }
            }
        },
        {
            ficheiro: "utilizadores.csv", destino: "op_programadores",
            campos: {
                _id: "$dados.userId",
                nome: "$dados.nome",
                email: "$dados.email",
                equipa: "$dados.equipaId",
                perfil: "$dados.perfil",
                dataEntrada: { $toDate: "$dados.dataEntrada" }
            }
        },
        {
            ficheiro: "projetos.csv", destino: "op_projetos",
            campos: {
                _id: "$dados.projetoId",
                nome: "$dados.nome",
                equipa: "$dados.equipaId",
                linguagemPrincipal: "$dados.linguagemPrincipal",
                sensibilidade: "$dados.classificacaoDados"
            }
        },
        {
            ficheiro: "templates.csv", destino: "op_templates",
            campos: {
                _id: "$dados.templateId",
                missao: "$dados.tipoTarefa",
                versao: { $toInt: "$dados.versao" },
                emVigorDesde: { $toDate: "$dados.dataInicio" },
                descricao: "$dados.descricao"
            }
        }
    ];

    function pipeline(fonte) {
        return [{ $match: { ficheiro: fonte.ficheiro } }, { $project: fonte.campos }];
    }

    // São apenas os cinco ficheiros de referência. Validar todos antes de escrever.
    const ids = {};
    for (const fonte of fontes) {
        const documentos = origem.aggregate(pipeline(fonte)).toArray();
        const chaves = new Set(documentos.map(d => d._id));
        if (!documentos.length || chaves.size !== documentos.length || documentos.some(d => !d._id)) {
            throw new Error(fonte.ficheiro + ": origem vazia ou identificador em falta/repetido.");
        }
        ids[fonte.destino] = chaves;
        for (const d of documentos) {
            if (fonte.destino === "op_modelos" && !niveis.includes(d.sensibilidadeMax)) {
                throw new Error("Sensibilidade desconhecida em " + d._id);
            }
            if (fonte.destino === "op_equipas" &&
                d.modelosAutorizados.some(m => !ids.op_modelos.has(m))) {
                throw new Error("Modelo desconhecido em " + d._id);
            }
            if (["op_programadores", "op_projetos"].includes(fonte.destino) &&
                !ids.op_equipas.has(d.equipa)) {
                throw new Error("Equipa desconhecida em " + d._id);
            }
            if (fonte.destino === "op_projetos" && !niveis.includes(d.sensibilidade)) {
                throw new Error("Sensibilidade desconhecida em " + d._id);
            }
        }
    }

    // Uma repetição só insere IDs em falta e preserva alterações operacionais.
    let total = 0;
    for (const fonte of fontes) {
        origem.aggregate([
            ...pipeline(fonte),
            { $merge: {
                into: fonte.destino, on: "_id",
                whenMatched: "keepExisting", whenNotMatched: "insert"
            } }
        ]).toArray();

        const esperados = Array.from(ids[fonte.destino]);
        const encontrados = db.getCollection(fonte.destino).countDocuments({
            _id: { $in: esperados }
        });
        if (encontrados !== esperados.length) {
            throw new Error("Carga incompleta em " + fonte.destino);
        }
        print(fonte.destino + ": " + encontrados + " IDs confirmados");
        total += encontrados;
    }
    print("Total de IDs confirmados: " + total);
})();
