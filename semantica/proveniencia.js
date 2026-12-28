// Farol | PROV-O | Executar com mongosh a partir da raiz do projeto.
// Sem PEI_REGISTAR_OURO=1 apenas consulta o estado atual das colecoes.
(() => {
    if (db.getName() !== "pei") throw new Error("Seleciona a base de dados pei.");

    // 1. Entidades consumidas e produzidas pela atividade.
    const script = "medallion/03-ouro.js";
    const usou = ["prata_solicitacoes", "op_equipas"];
    const gerou = [
        "ouro_saldo_equipa_mes", "ouro_procura_diaria",
        "ouro_desempenho_modelo", "ouro_consumo_programador_dia",
        "ouro_rejeicoes_semana", "ouro_procura_horaria",
        "ouro_cache_mes", "ouro_templates_missao"
    ];
    const historico = db.getCollection("sem_proveniencia");
    function contar(nomes) {
        const totais = {};
        for (const nome of nomes) {
            totais[nome] = db.getCollection(nome).countDocuments({});
        }
        return totais;
    }
    const somar = totais => Object.values(totais).reduce((soma, n) => soma + n, 0);

    // 2. A previsao nao executa o script nem inventa uma execucao anterior.
    const env = process.env;
    if (env.PEI_REGISTAR_OURO !== "1" || env.PEI_PREVER === "1") {
        const entradas = contar(usou);
        const saidas = contar(gerou);
        printjson({script, entradas, saidas, totalOuroAtual: somar(saidas)});
        print("Previsao concluida. Nenhum dado gravado.");
        return;
    }
    if (env.PEI_GRAVAR_OURO !== "1") throw new Error("Falta PEI_GRAVAR_OURO=1.");

    // 3. Uma atividade nova por execucao. O agente e o processo de software.
    const iniciadaEm = new Date();
    const id = "exec-" + iniciadaEm.toISOString() + "-ouro-" + new ObjectId().toHexString();
    const entradas = contar(usou);
    if (!entradas.prata_solicitacoes || !entradas.op_equipas) {
        throw new Error("Verifica a Prata e as equipas antes da execucao.");
    }
    const atividade = {
        _id: id, tipo: "prov:Activity", script, usou, gerou: [],
        destinosPrevistos: gerou, agente: "Farol/mongosh", iniciadaEm,
        terminadaEm: null, estado: "em_curso", entradas,
        // Volume logico da fonte principal. As referencias ficam em entradas.
        registosLidos: entradas.prata_solicitacoes, registosEscritos: null
    };
    historico.insertOne(atividade);

    // 4. So declarar os resultados depois das validacoes do proprio script.
    try {
        if (load(script) === false) throw new Error("Falha ao carregar " + script);
        const saidas = contar(gerou);
        const fim = {
            estado: "concluida", terminadaEm: new Date(), gerou, saidas,
            // Grupos materializados pelo lote completo, incluindo substituicoes.
            registosEscritos: somar(saidas)
        };
        const r = historico.updateOne({_id: id, estado: "em_curso"}, {$set: fim});
        if (r.matchedCount !== 1) throw new Error("Atividade nao encontrada.");
    } catch (erro) {
        // Uma falha pode deixar resultados parciais. Nao declarar sucesso.
        historico.updateOne({_id: id, estado: "em_curso"}, {$set: {
            estado: "falhou", terminadaEm: new Date(), erro: erro.name || "Erro"
        }});
        throw erro;
    }
    printjson(historico.findOne({_id: id}));
})();
