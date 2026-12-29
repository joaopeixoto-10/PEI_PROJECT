// Função partilhada pelos scripts mongosh. Carregar este ficheiro não escreve na BD.
globalThis.farolRegistar = function ({script, usou, destinos, principais, execucaoPrata = null}) {
    if (db.getName() !== "pei" || process.env.PEI_PREVER === "1")
        throw new Error("Verifica a base pei e o modo de previsão.");
    const historico = db.getCollection("sem_proveniencia");
    function contar(nomes) {
        const totais = {};
        for (const nome of nomes) totais[nome] = db.getCollection(nome).countDocuments({});
        return totais;
    }
    const entradas = contar(usou);
    if (execucaoPrata !== null && !historico.findOne({
        _id: execucaoPrata, script: "medallion/02-prata.js", estado: "concluida",
        gerou: "prata_solicitacoes", registosEscritos: entradas.prata_solicitacoes
    })) throw new Error("A execução da Prata não corresponde à entrada da Ouro.");

    const iniciadaEm = new Date();
    const etapa = script.split("/").pop().replace(/^\d+-/, "").replace(/\.js$/, "");
    const _id = "exec-" + iniciadaEm.toISOString() + "-" + etapa + "-" + new ObjectId().toHexString();
    historico.insertOne({
        _id, tipo: "prov:Activity", agente: "Farol/mongosh", script, usou, entradas,
        execucaoPrata, iniciadaEm, terminadaEm: null, estado: "em_curso",
        destinosPrevistos: destinos, gerou: [],
        registosLidos: principais.reduce((n, k) => n + entradas[k], 0), registosEscritos: null
    });
    try {
        if (load(script) === false) throw new Error("Falha ao carregar " + script);
        const saidas = contar(destinos);
        const fim = {
            estado: "concluida", terminadaEm: new Date(), gerou: destinos, saidas,
            registosEscritos: Object.values(saidas).reduce((a,b) => a+b, 0)
        };
        const r = historico.updateOne({_id, estado:"em_curso"}, {$set:fim});
        if (r.matchedCount !== 1) throw new Error("Atividade não encontrada.");
        return _id;
    } catch (erro) {
        historico.updateOne({_id, estado:"em_curso"}, {$set:{
            estado:"falhou", terminadaEm:new Date(), erro:erro.name || "Erro"
        }});
        throw erro;
    }
};
