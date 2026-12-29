// Só para uma instalação nova, DEPOIS da importação dos sete CSV.
(() => {
    if (db.getName() !== "pei") throw new Error("Seleciona a base pei.");
    const bronze = ["equipas","modelos","programadores","projetos","templates","pedidos","avaliacoes"]
        .map(n => "bronze_" + n);
    const op = ["op_equipas","op_modelos","op_programadores","op_projetos","op_templates"];
    const etapas = [
        {script:"medallion/01-bronze.js", usou:["landing_csv"], destinos:bronze,
            principais:["landing_csv"]},
        {script:"medallion/01-operacionais.js", usou:["landing_csv"], destinos:op,
            principais:["landing_csv"]},
        {script:"medallion/02-quarentena.js", usou:["bronze_pedidos","bronze_avaliacoes",
            "bronze_programadores","bronze_projetos","bronze_modelos"], destinos:["quarentena_registos"],
            principais:["bronze_pedidos","bronze_avaliacoes"]}
    ];
    const api = ["op_solicitacoes","op_veredictos","op_cache","op_saldos"];
    const existentes = db.getCollectionNames();
    const ocupadas = existentes.filter(n => n !== "landing_csv" && !n.startsWith("system.") &&
        db.getCollection(n).findOne({}, {_id:1}));
    const linhas = db.getCollection("landing_csv").countDocuments({});
    printjson({linhas, ocupadas, scripts: etapas.map(e => e.script)});
    if (process.env.PEI_CARGA_INICIAL !== "1" || process.env.PEI_PREVER === "1") {
        print("Diagnostico inicial. Nenhum dado gravado.");
        return;
    }
    if (ocupadas.length || linhas !== 38735)
        throw new Error("Só para uma base nova com o lote CSV fornecido. Não repetir a carga.");
    if (load("semantica/atividade.js") === false) throw new Error("Falta o módulo de proveniência.");
    for (const etapa of etapas) print(globalThis.farolRegistar(etapa));
    for (const nome of api) if (!existentes.includes(nome)) db.createCollection(nome);
})();
