// Função partilhada pelos scripts mongosh. Carregar este ficheiro não escreve na BD.
globalThis.farolRegistar = function ({script, usou, destinos, principais, execucaoPrata = null, execucaoCarga = null}) {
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

    if (globalThis.farolAtividade) throw new Error("Já existe uma transformação em curso nesta sessão.");
    if (script === "medallion/03-ouro.js" && (!execucaoPrata ||
        db.getCollection("prata_solicitacoes").countDocuments({"_prov.execucao":execucaoPrata})
            !== entradas.prata_solicitacoes))
        throw new Error("Prata ausente ou de outro lote. Executa medallion/run-all.js.");
    // Mesmo relógio de _prov.geradoEm, mesmo que o PC tenha um desvio.
    const [relogio] = db.getCollection(principais[0]).aggregate([
        {$limit:1}, {$project:{_id:0, agora:"$$NOW"}}
    ]).toArray();
    if (!relogio) throw new Error("Fonte principal vazia: " + principais[0]);
    const iniciadaEm = relogio.agora;
    const etapa = script.split("/").pop().replace(/^\d+-/, "").replace(/\.js$/, "");
    const _id = "exec-" + iniciadaEm.toISOString() + "-" + etapa + "-" + new ObjectId().toHexString();
    historico.insertOne({
        _id, tipo: "prov:Activity", agente: "Farol/mongosh", script, usou, entradas,
        execucaoPrata, execucaoCarga, iniciadaEm, terminadaEm: null, estado: "em_curso",
        destinosPrevistos: destinos, gerou: [],
        registosLidos: principais.reduce((n, k) => n + entradas[k], 0), registosEscritos: null
    });
    try {
        // O script carregado recebe o identificador antes do primeiro $merge.
        globalThis.farolAtividade = {script, id: _id};
        if (load(script) === false) throw new Error("Falha ao carregar " + script);
        const saidas = contar(destinos);
        for (const nome of destinos) {
            if (!nome.startsWith("prata_") && !nome.startsWith("ouro_")) continue;
            const marcados = db.getCollection(nome).countDocuments({
                "_prov.execucao":_id, "_prov.geradoEm":{$type:"date"}
            });
            if (marcados !== saidas[nome]) throw new Error("Lote misturado em " + nome);
        }
        const fim = {
            estado: "concluida", gerou: destinos, saidas,
            registosEscritos: Object.values(saidas).reduce((a,b) => a+b, 0)
        };
        const r = historico.updateOne({_id, estado:"em_curso"}, {$set:fim, $currentDate:{terminadaEm:true}});
        if (r.matchedCount !== 1) throw new Error("Atividade não encontrada.");
        return _id;
    } catch (erro) {
        historico.updateOne({_id, estado:"em_curso"}, {$set:{
            estado:"falhou", erro:erro.name || "Erro"
        }, $currentDate:{terminadaEm:true}});
        throw erro;
    } finally {
        delete globalThis.farolAtividade;
    }
};
