// Apenas leitura. Exemplo histórico para a defesa. Não mostra resumo, e-mail ou XML.
(() => {
    if (db.getName() !== "pei") throw new Error("Seleciona a base pei.");
    const codigo = process.env.PEI_PEDIDO || "R000684";
    const col = n => db.getCollection(n);
    const p = col("prata_solicitacoes").findOne({_id:codigo, origem:"csv"});
    if (!p) throw new Error("Indica um pedido CSV válido da Prata.");
    function linha(nome) {
        const linhas = col(nome).aggregate([
            {$match:{pedidoId:codigo}},
            {$lookup:{from:"quarentena_registos",localField:"_id",foreignField:"_id",as:"erros"}},
            {$match:{"erros.0":{$exists:false}}},
            {$project:{_id:1,ficheiro:"$_ingestao.ficheiro",linha:"$_ingestao.linha",
                carregadoEm:"$_ingestao.carregadoEm"}}
        ]).toArray();
        if (linhas.length > 1) throw new Error("Origem ambígua em " + nome);
        return linhas[0] || null;
    }
    const pedido = linha("bronze_pedidos");
    const avaliacao = linha("bronze_avaliacoes");
    if (!pedido || Boolean(p.veredicto) !== Boolean(avaliacao))
        throw new Error("Origem CSV incompatível com a Prata.");
    const destino = "ouro_saldo_equipa_mes";
    const chave = {equipa:p.equipa.id, mes:p.tempo.mes};
    const grupo = col(destino).findOne({_id:chave});
    if (!grupo) throw new Error("Falta o grupo da Q1.");
    function atividade(nome) {
        const d = col("sem_catalogo").findOne({_id:nome});
        if (!d || !d.ultimaExecucao) throw new Error("Falta proveniência de " + nome);
        const a = col("sem_proveniencia").findOne({_id:d.ultimaExecucao,estado:"concluida",gerou:nome});
        if (!a) throw new Error("Atividade inválida para " + nome);
        return a;
    }
    const prata = atividade("prata_solicitacoes");
    const ouro = atividade(destino);
    if (ouro.execucaoPrata && ouro.execucaoPrata !== prata._id)
        throw new Error("A Ouro não corresponde à Prata atual.");
    printjson({codigo, pedido, avaliacao, grupoQ1:grupo._id,
        execucaoPrata:prata._id, execucaoOuro:ouro._id,
        prataUsadaPelaOuro:ouro.execucaoPrata || null});
    print(ouro.execucaoPrata ? "Ligacao Prata-Ouro confirmada." :
        "Sem ligacao explicita entre execucoes. Nao inferir pela hora.");
})();
