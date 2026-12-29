// Farol | Pessoa B | mongosh sobre pei. Por omissão só faz leituras.
// PEI_CRIAR_INDICES=1 autoriza a criação. PEI_PREVER=1 força o diagnóstico.
(() => {
    if (db.getName() !== "pei") throw new Error("Seleciona a base pei.");
    const criar = process.env.PEI_CRIAR_INDICES === "1" && process.env.PEI_PREVER !== "1";
    const semana = { $gte: "2026-01-08", $lt: "2026-01-15" };
    // Os dois primeiros testes reproduzem apenas o filtro inicial por período.
    // Os outros refletem os filtros de registarEfeitos, sem executar o $merge.
    const testes = [
        { nome: "q2_dia", colecao: "ouro_procura_diaria",
          chave: { "_id.dia": 1 }, filtro: { "_id.dia": semana } },
        { nome: "q5_dia", colecao: "ouro_consumo_programador_dia",
          chave: { "_id.dia": 1 }, filtro: { "_id.dia": semana } },
        { nome: "op_equipa_recebida", colecao: "op_solicitacoes",
          chave: { "conteudo.equipa": 1, recebidaEm: 1 },
          filtro: { "conteudo.equipa": "T01", recebidaEm: {
              $gte: new Date("2026-01-01T00:00:00Z"), $lt: new Date("2026-02-01T00:00:00Z")
          } } },
        { nome: "op_chave_cache", colecao: "op_solicitacoes",
          chave: { chaveCache: 1 }, filtro: { chaveCache: "exemplo-sem-correspondencia" } }
    ];
    const op = db.getCollection("op_solicitacoes");
    const amostra = op.findOne({ "conteudo.equipa": { $type: "string" }, recebidaEm: { $type: "date" } },
                               { "conteudo.equipa": 1, recebidaEm: 1 });
    if (amostra) {
        const ano = amostra.recebidaEm.getUTCFullYear(), mes = amostra.recebidaEm.getUTCMonth();
        testes[2].filtro = { "conteudo.equipa": amostra.conteudo.equipa, recebidaEm: {
            $gte: new Date(Date.UTC(ano, mes, 1)), $lt: new Date(Date.UTC(ano, mes + 1))
        } };
    }
    const cache = op.findOne({ chaveCache: { $type: "string" } }, { chaveCache: 1 });
    if (cache) testes[3].filtro.chaveCache = cache.chaveCache;

    // Percorrer a árvore do plano vencedor, incluindo FETCH e planos aninhados.
    function etapas(no, lista) {
        if (!no || typeof no !== "object") return;
        if (typeof no.stage === "string") lista.push(no.stage + (no.indexName ? " " + no.indexName : ""));
        for (const filho of Object.values(no)) etapas(filho, lista);
    }
    function medir(t, colecao, fase) {
        const e = colecao.find(t.filtro).explain("executionStats");
        const plano = [];
        etapas(e.queryPlanner.winningPlan, plano);
        const s = e.executionStats;
        printjson({ teste: t.nome, fase, plano, nReturned: s.nReturned,
            totalDocsExamined: s.totalDocsExamined, totalKeysExamined: s.totalKeysExamined,
            executionTimeMillis: s.executionTimeMillis });
        if (!s.nReturned) print("Sem exemplos correspondentes. Desempenho por validar com dados da API.");
        return s.nReturned;
    }
    const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const existentes = db.getCollectionNames();
    for (const t of testes) {
        if (!existentes.includes(t.colecao)) throw new Error("Colecao em falta: " + t.colecao);
        const indices = db.getCollection(t.colecao).getIndexes();
        if (indices.some(i => i.name === t.nome && !igual(i.key, t.chave)))
            throw new Error("Nome de indice em conflito: " + t.nome);
        t.existe = indices.some(i => igual(i.key, t.chave) && !i.hidden && !i.partialFilterExpression && !i.sparse);
    }
    for (const t of testes) {
        const col = db.getCollection(t.colecao);
        print(t.colecao + " | " + t.nome + (t.existe ? " | existente" : " | proposto"));
        const antes = medir(t, col, "atual");
        if (!criar || t.existe) continue;
        col.createIndex(t.chave, { name: t.nome });
        if (!col.getIndexes().some(i => igual(i.key, t.chave))) throw new Error("Verifica " + t.nome);
        if (medir(t, col, "depois") !== antes)
            throw new Error("Numero de resultados alterado. Verifica se os dados mudaram.");
    }
    print(criar ? "Quatro definicoes de indices confirmadas." : "Diagnostico concluido. Nenhum indice criado.");
})();