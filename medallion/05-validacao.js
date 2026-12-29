// Farol | Validação de leitura para o lote CSV fornecido e os dados atuais da API.
// Executar depois de atualizar Prata, Ouro, índices e camada semântica.
(() => {
    if (db.getName() !== "pei") throw new Error("Seleciona a base pei.");
    const col = nome => db.getCollection(nome);
    const contar = (nome, filtro = {}) => col(nome).countDocuments(filtro);
    const falhas = [];
    function conferir(nome, atual, esperado) {
        const ok = atual === esperado;
        print((ok ? "OK " : "FALHA ") + nome + " | " + atual + " / " + esperado);
        if (!ok) falhas.push(nome);
    }

    // 1. Apenas o lote de origem tem tamanho fixo.
    const fontes = { equipas: 6, modelos: 5, programadores: 48, projetos: 14,
        templates: 10, pedidos: 24235, avaliacoes: 14417 };
    conferir("landing_csv", contar("landing_csv"), Object.values(fontes).reduce((a,b) => a+b, 0));
    for (const [nome, n] of Object.entries(fontes)) conferir("bronze_" + nome, contar("bronze_" + nome), n);
    const excluidos = nome => contar("quarentena_registos", { colecaoOrigem: "bronze_" + nome });
    const prata = "prata_solicitacoes";
    const csv = fontes.pedidos - excluidos("pedidos");
    const api = contar("op_solicitacoes");
    conferir("Prata CSV", contar(prata, {origem:"csv"}), csv);
    conferir("Veredictos CSV", contar(prata, {origem:"csv", veredicto:{$ne:null}}),
        fontes.avaliacoes - excluidos("avaliacoes"));
    conferir("Prata API", contar(prata, {origem:"api"}), api);
    conferir("Veredictos API", contar(prata, {origem:"api", veredicto:{$ne:null}}),
        contar("op_veredictos", {aceite:true}));
    if (!api) print("AVISO: sem pedidos da API. Falta teste de integracao.");
    conferir("Prata total", contar(prata), csv + api);

    // 2. Comparar totais da Ouro com a Prata. Cada conjunto tem o seu denominador.
    const ouro = db.getCollectionNames().filter(n => n.startsWith("ouro_"));
    const [lote] = col("sem_proveniencia").aggregate([
        {$match:{estado:"concluida", script:"medallion/03-ouro.js"}},
        {$sort:{terminadaEm:-1, _id:-1}}, {$limit:1}
    ]).toArray();
    if (!lote) throw new Error("Falta a execucao da Ouro.");
    conferir("Colecoes Ouro", ouro.length, 8);
    conferir("Entradas da Ouro", lote.registosLidos, csv + api);
    let grupos = 0;
    for (const nome of ouro) {
        const n = contar(nome);
        conferir(nome, n, lote.saidas[nome]);
        grupos += n;
    }
    conferir("Grupos Ouro", grupos, lote.registosEscritos);
    function soma(nome, campo) {
        const [r] = col(nome).aggregate([{$group:{_id:null, total:{$sum:"$"+campo}}}]).toArray();
        return r ? r.total : 0;
    }
    for (const nome of ["ouro_procura_diaria","ouro_procura_horaria","ouro_cache_mes","ouro_templates_missao"])
        conferir(nome + " pedidos", soma(nome,"pedidos"), csv + api);
    conferir("Rejeitados", soma("ouro_rejeicoes_semana","pedidos"), contar(prata,{estado:"rejeitado"}));
    // Uma tentativa que falhou conta como rejeição, mas não como chamada evitada.
    conferir("Q6 sem poupanca em erro_modelo", contar("ouro_rejeicoes_semana", {
        "_id.motivo": "erro_modelo",
        $or: [
            {tokensEvitadosEstimados: {$ne: 0}}, {custoEvitadoEUR: {$ne: 0}},
            {$expr: {$ne: ["$semEstimativa", "$pedidos"]}}
        ]
    }), 0);
    conferir("Cache", soma("ouro_cache_mes","daCache"), contar(prata,{estado:"cache"}));
    conferir("Avaliados", soma("ouro_desempenho_modelo","avaliados"), contar(prata,{veredicto:{$ne:null}}));
    conferir("Tokens", soma("ouro_saldo_equipa_mes","tokens"),
        soma(prata,"consumo.tokensEntrada") + soma(prata,"consumo.tokensSaida"));
    conferir("Custo EUR", Math.abs(soma("ouro_saldo_equipa_mes","custoEUR") -
        soma(prata,"consumo.custoEUR")) < 1e-8, true);

    // 3. Validar o lote de qualidade, a cobertura do catálogo e os índices.
    const medidas = col("sem_qualidade").find({execucao:lote._id}).toArray();
    const motivos = col(prata).distinct("motivoRejeicao",{estado:"rejeitado"});
    conferir("Metricas DQV", medidas.length, 38 + 2 * motivos.length + 7);
    conferir("Percentagens invalidas", medidas.filter(m => !m.denominador ||
        !Number.isFinite(m.valor) || m.valor < 0 || m.valor > 100 ||
        Math.abs(m.valor - 100*m.numerador/m.denominador) > 1e-8).length, 0);
    const catalogo = col("sem_catalogo").find({}).toArray();
    // A identidade da atividade tem de coincidir em todos os documentos do lote.
    if (!lote.execucaoPrata) throw new Error("Falta a ligação à Prata. Executa o novo run-all.js.");
    const atividadePrata = col("sem_proveniencia").findOne({
        _id:lote.execucaoPrata, estado:"concluida", gerou:prata
    });
    if (!atividadePrata) throw new Error("Atividade Prata em falta.");
    conferir("Datas das medicoes DQV", contar("sem_qualidade", {
        execucao:lote._id, calculadaEm:{$type:"date", $gte:lote.terminadaEm}
    }), medidas.length);
    if (process.env.PEI_EXECUCAO) conferir("Ouro do lote", lote._id, process.env.PEI_EXECUCAO);
    for (const nome of [prata, ...ouro]) {
        const atividade = nome === prata ? atividadePrata : lote;
        conferir("Proveniencia " + nome, contar(nome, {
            "_prov.execucao":atividade._id,
            "_prov.geradoEm":{$type:"date", $gte:atividade.iniciadaEm, $lte:atividade.terminadaEm}
        }), nome === prata ? csv + api : lote.saidas[nome]);
        conferir("Catalogo _prov " + nome, catalogo.some(d => d._id === nome &&
            d.campos.some(c => c.nome === "_prov.execucao")), true);
    }
    const [referencias] = col(prata).aggregate([
        {$match:{origem:"csv"}},
        {$lookup:{from:"bronze_pedidos", localField:"_prov.pedido", foreignField:"_id", as:"p"}},
        {$lookup:{from:"bronze_avaliacoes", localField:"_prov.avaliacao", foreignField:"_id", as:"a"}},
        {$match:{$expr:{$not:[{$and:[
            {$eq:[{$first:"$p.pedidoId"},"$_id"]},
            {$cond:[{$ne:["$veredicto",null]},
                {$eq:[{$first:"$a.pedidoId"},"$_id"]},
                {$eq:[{$type:"$_prov.avaliacao"},"null"]}]}
        ]}]}}},
        {$count:"erros"}
    ]).toArray();
    conferir("Referencias CSV invalidas", referencias ? referencias.erros : 0, 0);
    conferir("Referencias API invalidas", contar(prata, {origem:"api", $expr:{$not:[{$and:[
        {$eq:["$_prov.pedido","$_id"]},
        {$eq:["$_prov.avaliacao",{$cond:[{$ne:["$veredicto",null]},"$_id",null]}]}
    ]}]}}), 0);
    const esperada = process.env.PEI_EXECUCAO_PRATA;
    if (esperada || lote.execucaoPrata) {
        if (esperada) conferir("Prata do lote", lote.execucaoPrata, esperada);
        conferir("Proveniencia Prata para Ouro", contar("sem_proveniencia", {
            _id:lote.execucaoPrata, script:"medallion/02-prata.js", estado:"concluida",
            gerou:prata, registosEscritos:lote.entradas.prata_solicitacoes,
            terminadaEm:{$lte:lote.iniciadaEm}
        }), 1);
        conferir("Catalogo da Prata", catalogo.filter(d => d._id === prata &&
            d.ultimaExecucao === lote.execucaoPrata).length, 1);
    }
    const perguntas = catalogo.flatMap(d => d.perguntas);
    for (let i=1;i<=10;i++) conferir("Q"+i, perguntas.filter(q => q==="Q"+i).length, 1);
    conferir("Ouro com proveniencia", catalogo.filter(d => ouro.includes(d._id) &&
        d.ultimaExecucao === lote._id).length, 8);
    for (const [nome, chave] of [
        ["ouro_procura_diaria",{"_id.dia":1}], ["ouro_consumo_programador_dia",{"_id.dia":1}],
        ["op_solicitacoes",{"conteudo.equipa":1,recebidaEm:1}], ["op_solicitacoes",{chaveCache:1}]
    ]) conferir(nome+" "+JSON.stringify(chave), col(nome).getIndexes().some(i =>
        !i.hidden && !i.partialFilterExpression && !i.sparse && JSON.stringify(i.key)===JSON.stringify(chave)),true);
    if (falhas.length) throw new Error("Falhas: " + falhas.join(", "));
    print("Validacao concluida. Nenhum dado alterado.");
})();
