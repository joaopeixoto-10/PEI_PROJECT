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

    if (!db.getCollection("prata_solicitacoes").findOne({}, {_id:1}) ||
        !db.getCollection("op_equipas").findOne({}, {_id:1}))
        throw new Error("Verifica a Prata e as equipas antes da execução.");
    if (load("semantica/atividade.js") === false) throw new Error("Falta o módulo de proveniência.");
    const id = globalThis.farolRegistar({
        script, usou, destinos: gerou, principais: ["prata_solicitacoes"],
        execucaoPrata: env.PEI_EXECUCAO_PRATA || null
    });
    printjson(historico.findOne({_id:id}));
})();
