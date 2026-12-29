// Farol | Lote periódico em mongosh a partir da raiz de PEI_PROJECT.
// Requer carga inicial, Bronze, operacionais, quarentena e índices já instalados.
// Por omissão só diagnostica. PEI_EXECUTAR_LOTE=1 permite escrever.
// Executar um lote de cada vez, sem alterações concorrentes das origens.
(() => {
    if (db.getName() !== "pei") throw new Error("Seleciona a base pei.");
    const env = process.env;
    const gravar = env.PEI_EXECUTAR_LOTE === "1" && env.PEI_PREVER !== "1";
    const historico = db.getCollection("sem_proveniencia");
    const prata = "medallion/02-prata.js";
    const ouro = "medallion/03-ouro.js";
    const prov = "semantica/proveniencia.js";
    const qualidade = "semantica/qualidade.js";
    const catalogo = "semantica/catalogo.js";
    const validar = "medallion/05-validacao.js";
    const fs = require("fs");
    for (const f of [prata, ouro, prov, qualidade, catalogo, validar]) {
        if (!fs.readFileSync(f, "utf8").trim()) throw new Error("Ficheiro vazio: " + f);
    }
    const fontes = ["bronze_pedidos", "bronze_avaliacoes", "bronze_programadores",
        "bronze_equipas", "bronze_projetos", "bronze_modelos", "quarentena_registos",
        "op_solicitacoes", "op_veredictos", "op_programadores", "op_equipas",
        "op_projetos", "op_modelos"];
    const contar = n => db.getCollection(n).countDocuments({});
    const existentes = db.getCollectionNames();
    for (const n of fontes) {
        if (!existentes.includes(n)) throw new Error("Colecao em falta: " + n);
    }
    function executar(f) {
        print("LOTE | " + f);
        if (load(f) === false) throw new Error("Falha ao carregar " + f);
    }
    function ultimaOuro() {
        return historico.find({script: ouro, estado: "concluida"})
            .sort({terminadaEm:-1, _id:-1}).limit(1).toArray()[0];
    }
    function atualizarPrata() {
        const entradas = {};
        for (const n of fontes) entradas[n] = contar(n);
        const iniciadaEm = new Date();
        const _id = "exec-" + iniciadaEm.toISOString() + "-prata-" + new ObjectId().toHexString();
        historico.insertOne({
            _id, tipo:"prov:Activity", agente:"Farol/mongosh", script:prata,
            iniciadaEm, terminadaEm:null, estado:"em_curso", entradas, usou:fontes,
            destinosPrevistos:["prata_solicitacoes"], gerou:[],
            registosLidos:entradas.bronze_pedidos + entradas.op_solicitacoes,
            registosEscritos:null
        });
        try {
            executar(prata);
            const n = contar("prata_solicitacoes");
            const r = historico.updateOne({_id,estado:"em_curso"}, {$set:{
                estado:"concluida", terminadaEm:new Date(), gerou:["prata_solicitacoes"],
                saidas:{prata_solicitacoes:n}, registosEscritos:n
            }});
            if (r.matchedCount !== 1) throw new Error("Falha no registo da Prata.");
        } catch (erro) {
            historico.updateOne({_id,estado:"em_curso"}, {$set:{
                estado:"falhou", terminadaEm:new Date(), erro:erro.name || "Erro"
            }});
            throw erro;
        }
    }
    const flags = {
        PEI_PREVER: gravar ? "0" : "1",
        PEI_REGISTAR_OURO: gravar ? "1" : "0",
        PEI_GRAVAR_OURO: gravar ? "1" : "0",
        PEI_GRAVAR_QUALIDADE: gravar ? "1" : "0",
        PEI_GRAVAR_CATALOGO: gravar ? "1" : "0",
        PEI_EXECUCAO: ""
    };
    const anterior = {};
    for (const k of Object.keys(flags)) anterior[k] = env[k];
    try {
        for (const k of Object.keys(flags)) env[k] = flags[k];
        if (process.env.PEI_PREVER !== flags.PEI_PREVER) throw new Error("Verifica PEI_PREVER.");
        if (!gravar) {
            print("DIAGNOSTICO | Prata prevista e Ouro sobre a Prata atualmente gravada.");
            executar(prata);
            executar(ouro);
            print("Diagnostico concluido. Nenhum dado gravado.");
            return;
        }
        print("LOTE | gravacao");
        atualizarPrata();
        const antiga = ultimaOuro();
        // O script de proveniência já executa a Ouro. Não a repetir.
        executar(prov);
        const nova = ultimaOuro();
        if (!nova || nova._id === antiga?._id) throw new Error("Falta nova atividade da Ouro.");
        env.PEI_EXECUCAO = nova._id;
        executar(qualidade);
        executar(catalogo);
        executar(validar);
        print("Lote concluido e validado | " + nova._id);
    } finally {
        for (const k of Object.keys(anterior)) {
            if (anterior[k] === undefined) delete env[k];
            else env[k] = anterior[k];
        }
    }
})();