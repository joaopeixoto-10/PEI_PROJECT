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
    const atividade = "semantica/atividade.js";
    const existentes = db.getCollectionNames();
    for (const n of fontes) {
        if (!existentes.includes(n)) throw new Error("Colecao em falta: " + n);
    }
    function executar(f) {
        print("LOTE | " + f);
        if (load(f) === false) throw new Error("Falha ao carregar " + f);
    }
    const flags = {
        PEI_PREVER: gravar ? "0" : "1",
        PEI_REGISTAR_OURO: gravar ? "1" : "0",
        PEI_GRAVAR_OURO: gravar ? "1" : "0",
        PEI_GRAVAR_QUALIDADE: gravar ? "1" : "0",
        PEI_GRAVAR_CATALOGO: gravar ? "1" : "0",
        PEI_EXECUCAO: "", PEI_EXECUCAO_PRATA: ""
    };
    const anterior = {};
    for (const k of Object.keys(flags)) anterior[k] = env[k];
    try {
        for (const k of Object.keys(flags)) env[k] = flags[k];
        if (process.env.PEI_PREVER !== flags.PEI_PREVER) throw new Error("Verifica PEI_PREVER.");
        executar(atividade);
        if (typeof globalThis.farolRegistar !== "function") throw new Error("Falta a função de proveniência.");
        if (!gravar) {
            print("DIAGNOSTICO | Prata prevista e Ouro sobre a Prata atualmente gravada.");
            executar(prata);
            executar(ouro);
            print("Diagnostico concluido. Nenhum dado gravado.");
            return;
        }
        print("LOTE | gravacao");
        env.PEI_EXECUCAO_PRATA = globalThis.farolRegistar({
            script: prata, usou: fontes, destinos: ["prata_solicitacoes"],
            principais: ["bronze_pedidos", "op_solicitacoes"]
        });
        // Passar a execução exata da Prata, sem a inferir pela hora.
        executar(prov);
        const nova = historico.findOne({
            script: ouro, estado: "concluida", execucaoPrata: env.PEI_EXECUCAO_PRATA
        });
        if (!nova) throw new Error("Falta a ligação entre a Prata e a Ouro.");
        print("Prata de origem | " + nova.execucaoPrata);
        env.PEI_EXECUCAO = nova._id;
        // Na instalação nova, criar índices só depois de materializar a Ouro.
        if (env.PEI_CRIAR_INDICES === "1") executar("medallion/04-indices.js");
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