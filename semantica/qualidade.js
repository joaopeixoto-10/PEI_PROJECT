// Farol | DQV | mongosh a partir da raiz do projeto. Por omissao so le.
// execucao identifica o lote Ouro de referencia. calculadaEm data a medicao atual.
(() => {
    if (db.getName() !== "pei") throw new Error("Seleciona a base pei.");
    const gravar = process.env.PEI_GRAVAR_QUALIDADE === "1" && process.env.PEI_PREVER !== "1";
    const prata = db.getCollection("prata_solicitacoes");
    const destino = db.getCollection("sem_qualidade");
    const [lote] = db.getCollection("sem_proveniencia").aggregate([
        { $match: { script: "medallion/03-ouro.js", estado: "concluida" } },
        { $sort: { terminadaEm: -1, _id: -1 } }, { $limit: 1 }
    ]).toArray();
    if (!lote) throw new Error("Falta a proveniencia da Ouro.");

    // 1. Contrato da Prata. Medir tanto os objetos como os campos internos.
    const campos = [
        "_id", "origem", "instante", "estado", "resumo", "missao", "linguagem",
        "templateVersao", "motivoRejeicao", "programador", "programador.id",
        "programador.perfil", "equipa", "equipa.id", "equipa.nome", "projeto",
        "projeto.id", "projeto.nome", "modelo", "modelo.id", "modelo.nome",
        "consumo", "consumo.tokensEntrada", "consumo.tokensSaida",
        "consumo.latenciaMs", "consumo.custoEUR", "veredicto",
        "veredicto.desfecho", "veredicto.avaliadoEm", "veredicto.testes",
        "veredicto.testes.gerados", "veredicto.testes.passaram", "tempo",
        "tempo.dia", "tempo.mes", "tempo.semanaIso", "tempo.hora", "tempo.diaSemana"
    ];
    // Nulo, ausente e texto em branco contam como falta. Zero continua valido.
    const grupo = { _id: null, total: { $sum: 1 } };
    campos.forEach((nome, i) => {
        const campo = "$" + nome;
        const presente = { $cond: [
            { $eq: [{ $type: campo }, "string"] },
            { $ne: [{ $trim: { input: campo } }, ""] },
            { $ne: [{ $ifNull: [campo, null] }, null] }
        ] };
        grupo["c" + i] = { $sum: { $cond: [presente, 1, 0] } };
    });
    const [res] = prata.aggregate([{ $facet: {
        completude: [{ $group: grupo }],
        rejeicoes: [
            { $match: { estado: "rejeitado" } },
            { $group: { _id: { $ifNull: ["$motivoRejeicao", null] }, n: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]
    } }, { $set: { calculadaEm: "$$NOW" } }]).toArray();
    const [c] = res.completude;
    if (!c || c.total !== lote.registosLidos)
        throw new Error("Volume da Prata diferente do lote Ouro. Verifica a proveniencia.");

    // 2. Uma medicao por execucao, colecao, metrica e motivo.
    const calculadaEm = res.calculadaEm;
    const medidas = [];
    function medir(alvo, metrica, dimensao, numerador, denominador, motivo = null) {
        if (numerador > denominador) throw new Error("Contagem invalida em " + alvo);
        const execucao = lote._id;
        medidas.push({
            _id: { execucao, alvo, metrica, motivo }, execucao, alvo, metrica, motivo,
            dimensao, numerador, denominador, unidade: "%", calculadaEm,
            valor: denominador ? 100 * numerador / denominador : null
        });
    }
    campos.forEach((nome, i) => medir("prata_solicitacoes", "completude." + nome,
        "dqv:completeness", c["c" + i], c.total));

    // 3. Separar incidencia no total e distribuicao entre os rejeitados.
    const rejeitados = res.rejeicoes.reduce((s, r) => s + r.n, 0);
    for (const r of res.rejeicoes) {
        medir("prata_solicitacoes", "rejeicao.sobrePedidos", "farol:rejeicao", r.n, c.total, r._id);
        medir("prata_solicitacoes", "rejeicao.sobreRejeitados", "farol:rejeicao", r.n, rejeitados, r._id);
    }

    // 4. Incluir as origens com zero linhas em quarentena.
    const origens = ["bronze_equipas", "bronze_modelos", "bronze_programadores",
        "bronze_projetos", "bronze_templates", "bronze_pedidos", "bronze_avaliacoes"];
    const erros = db.getCollection("quarentena_registos").aggregate([
        { $group: { _id: "$colecaoOrigem", n: { $sum: 1 } } }
    ]).toArray();
    if (erros.some(e => !origens.includes(e._id))) throw new Error("Origem desconhecida.");
    for (const nome of origens) {
        const total = db.getCollection(nome).countDocuments({});
        if (!total) throw new Error("Origem vazia ou ausente: " + nome);
        const erro = erros.find(e => e._id === nome);
        medir(nome, "quarentena.percentagem", "dqv:consistency", erro ? erro.n : 0, total);
    }

    print("Execucao de referencia: " + lote._id);
    print("Pedidos: " + c.total + " | Rejeitados: " + rejeitados + " | Metricas: " + medidas.length);
    for (const m of medidas) {
        print(m.alvo + " | " + m.metrica + (m.motivo ? " | " + m.motivo : "") +
            " | " + m.numerador + "/" + m.denominador + " | " +
            (m.valor === null ? "n/a" : m.valor.toFixed(2) + "%"));
    }
    if (!gravar) {
        print("Previsao concluida. Nenhum dado gravado.");
        return;
    }

    // 5. Confirmar o lote antes de escrever. Preservar medicoes de outros lotes.
    if (process.env.PEI_EXECUCAO !== lote._id) throw new Error("Confirma o ID da previsao.");
    const filtro = { execucao: lote._id, metrica: { $in: [...new Set(medidas.map(m => m.metrica))] } };
    const chave = d => JSON.stringify([d.alvo, d.metrica, d.motivo]);
    const previstas = new Set(medidas.map(chave));
    if (destino.find(filtro).toArray().some(d => !previstas.has(chave(d))))
        throw new Error("Existem motivos anteriores diferentes. Verifica o lote antes de gravar.");
    destino.bulkWrite(medidas.map(m => ({
        replaceOne: { filter: { _id: m._id }, replacement: m, upsert: true }
    })));
    const gravadas = destino.find(filtro).toArray();
    const mapa = new Map(gravadas.map(m => [chave(m), m]));
    if (gravadas.length !== medidas.length || medidas.some(m => {
        const d = mapa.get(chave(m));
        return !d || d.valor !== m.valor || d.numerador !== m.numerador || d.denominador !== m.denominador;
    })) throw new Error("Divergencia nas medicoes gravadas.");
    print("Qualidade concluida. Metricas confirmadas: " + gravadas.length);
})();
