// Farol | Pessoa B | Catálogo inspirado em DCAT. Executar na raiz com mongosh.
// Pré-visualização por omissão. O dicionário fica no fim para facilitar a consulta.
(() => {
    if (db.getName() !== "pei") throw new Error("Seleciona a base pei.");
    const destino = db.getCollection("sem_catalogo");
    const gravar = process.env.PEI_GRAVAR_CATALOGO === "1" && process.env.PEI_PREVER !== "1";

    // 1. Só uma atividade concluída que gerou a coleção comprova a sua atualização.
    const ultimas = db.getCollection("sem_proveniencia").aggregate([
        { $match: { estado: "concluida" } },
        { $unwind: "$gerou" },
        { $sort: { terminadaEm: -1, _id: -1 } },
        { $group: { _id: "$gerou", execucao: { $first: "$_id" } } }
    ]).toArray();
    const porColecao = new Map(ultimas.map(a => [a._id, a.execucao]));

    // 2. Transformar cada definição num documento por coleção.
    const documentos = definir().map(([_id, titulo, descricao, camada, grao, perguntas, lista]) => ({
        _id, titulo, descricao, camada, grao, perguntas,
        campos: lista.map(([nome, tipo, unidade, descricao]) => ({ nome, tipo, unidade, descricao })),
        ultimaExecucao: porColecao.get(_id) ?? null
    }));

    // A origem detalhada é partilhada pelo lote em sem_proveniencia.
    for (const d of documentos) {
        if (d._id === "landing_csv" || d._id === "sem_proveniencia")
            d.campos.push({nome:"execucaoCarga", tipo:"string|null", unidade:null,
                descricao:"Identificador da carga inicial quando registada"});
        if (d.camada === "bronze") d.campos.push(
            {nome:"_ingestao.execucaoCarga", tipo:"string|null", unidade:null, descricao:"Importação dos CSV nas novas instalações"},
            {nome:"_ingestao.execucao", tipo:"string|null", unidade:null, descricao:"Atividade Bronze nas novas instalações"}
        );
        if (d.camada !== "prata" && d.camada !== "ouro") continue;
        d.campos.push(
            {nome:"_prov", tipo:"object", unidade:null, descricao:"Proveniência desta materialização"},
            {nome:"_prov.execucao", tipo:"string", unidade:null, descricao:"Chave da atividade em sem_proveniencia"},
            {nome:"_prov.geradoEm", tipo:"date", unidade:null, descricao:"Instante da agregação no servidor"}
        );
        if (d.camada === "prata") d.campos.push(
            {nome:"_prov.pedido", tipo:"string|objectId", unidade:null, descricao:"Chave em bronze_pedidos ou op_solicitacoes, segundo a origem"},
            {nome:"_prov.avaliacao", tipo:"string|null", unidade:null, descricao:"Chave em bronze_avaliacoes ou op_veredictos, quando aceite pela integração"}
        );
    }

    // 3. Validar o contrato antes da escrita. Não apagar entradas desconhecidas.
    const nomes = new Set(documentos.map(d => d._id));
    if (nomes.size !== documentos.length) throw new Error("Coleção repetida.");
    const existentes = new Set(db.getCollectionNames());
    const outras = [...existentes].filter(n => !nomes.has(n) && !n.startsWith("system."));
    if (outras.length) print("Aviso: fora do catálogo: " + outras.join(", "));
    const perguntas = documentos.flatMap(d => d.perguntas);
    for (let i = 1; i <= 10; i++) {
        if (perguntas.filter(q => q === "Q" + i).length !== 1)
            throw new Error("Verifica a associação da Q" + i);
    }
    for (const d of documentos) {
        if (!existentes.has(d._id) && d._id !== "sem_catalogo")
            throw new Error("Coleção em falta: " + d._id);
        if (!d.campos.length || new Set(d.campos.map(c => c.nome)).size !== d.campos.length)
            throw new Error("Verifica os campos de " + d._id);
        if (d.camada === "ouro" && !d.ultimaExecucao)
            throw new Error("Falta proveniência de " + d._id);
        print(d._id + " | " + d.campos.length + " campos | " + d.perguntas.join(", "));
    }
    printjson(documentos.find(d => d._id === "ouro_saldo_equipa_mes"));
    print("Colecoes: " + documentos.length + " | Perguntas: " + perguntas.length +
        " | Com proveniencia: " + documentos.filter(d => d.ultimaExecucao).length);
    if (!gravar) {
        print("Previsao concluida. Nenhum dado gravado.");
        return;
    }

    // 4. Atualizar por nome e reler o resultado. Repetir não cria novas entradas.
    destino.bulkWrite(documentos.map(d => ({
        replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true }
    })));
    const lidos = destino.find({ _id: { $in: [...nomes] } }).toArray();
    const mapa = new Map(lidos.map(d => [d._id, d]));
    for (const d of documentos) {
        const atual = mapa.get(d._id);
        if (!atual || Object.keys(d).some(k => JSON.stringify(d[k]) !== JSON.stringify(atual[k])))
            throw new Error("Divergência em " + d._id);
    }
    print("Catalogo confirmado: " + lidos.length + " colecoes.");

    // Tipos do contrato. | indica alternativas. Unidade null significa sem unidade física.
    // Cada linha de campo contém nome, tipo, unidade e descrição. Sem dados pessoais.
    function definir() {
        return [
        ["bronze_avaliacoes", "CSV de avaliacoes", "Valores originais de avaliacoes com identificação da linha de origem.", "bronze", "linha do CSV", [], [
            ["_id", "string", null, "Chave por linha do CSV"],
            ["_ingestao", "object", null, "Origem e instante de importação"],
            ["_ingestao.carregadoEm", "date", null, "Instante de ingestão"],
            ["_ingestao.ficheiro", "string", null, "Nome do CSV original"],
            ["_ingestao.linha", "int", null, "Número de linha no CSV"],
            ["dataHora", "string", null, "Data e hora no formato original"],
            ["pedidoId", "string", null, "Identificador do pedido"],
            ["resultado", "string", null, "aceite, aceite_com_alteracoes ou rejeitado"],
            ["testesGerados", "string", null, "Nas tarefas de testes: número de testes gerados"],
            ["testesPassaram", "string", null, "Nas tarefas de testes: número de testes gerados que passaram"]
        ]],
        ["bronze_equipas", "CSV de equipas", "Valores originais de equipas com identificação da linha de origem.", "bronze", "linha do CSV", [], [
            ["_id", "string", null, "Chave por linha do CSV"],
            ["_ingestao", "object", null, "Origem e instante de importação"],
            ["_ingestao.carregadoEm", "date", null, "Instante de ingestão"],
            ["_ingestao.ficheiro", "string", null, "Nome do CSV original"],
            ["_ingestao.linha", "int", null, "Número de linha no CSV"],
            ["departamento", "string", null, "Departamento a que pertence"],
            ["equipaId", "string", null, "Equipa responsável (ver equipas.csv)"],
            ["modelosAutorizados", "string", null, "Modelos permitidos à equipa"],
            ["nome", "string", null, "Nome da entidade"],
            ["orcamentoMensalEUR", "string", "EUR", "Orçamento mensal para utilização de IA, em euros"]
        ]],
        ["bronze_modelos", "CSV de modelos", "Valores originais de modelos com identificação da linha de origem.", "bronze", "linha do CSV", [], [
            ["_id", "string", null, "Chave por linha do CSV"],
            ["_ingestao", "object", null, "Origem e instante de importação"],
            ["_ingestao.carregadoEm", "date", null, "Instante de ingestão"],
            ["_ingestao.ficheiro", "string", null, "Nome do CSV original"],
            ["_ingestao.linha", "int", null, "Número de linha no CSV"],
            ["classificacaoMaxDados", "string", null, "Classificação máxima dos dados que podem ser enviados ao modelo (publico < interno < confidencial)"],
            ["contextoMaxTokens", "string", "tokens", "Número máximo de tokens de entrada aceites"],
            ["fornecedor", "string", null, "Fornecedor do modelo"],
            ["latenciaMediaMs", "string", "ms", "Latência média de resposta, em milissegundos"],
            ["modeloId", "string", null, "Modelo pedido (ver modelos.csv)"],
            ["nome", "string", null, "Nome da entidade"],
            ["precoInputPor1MTokensEUR", "string", "EUR/1M tokens", "Preço, em euros, por milhão de tokens de entrada"],
            ["precoOutputPor1MTokensEUR", "string", "EUR/1M tokens", "Preço, em euros, por milhão de tokens de saída"]
        ]],
        ["bronze_pedidos", "CSV de pedidos", "Valores originais de pedidos com identificação da linha de origem.", "bronze", "linha do CSV", [], [
            ["_id", "string", null, "Chave por linha do CSV"],
            ["_ingestao", "object", null, "Origem e instante de importação"],
            ["_ingestao.carregadoEm", "date", null, "Instante de ingestão"],
            ["_ingestao.ficheiro", "string", null, "Nome do CSV original"],
            ["_ingestao.linha", "int", null, "Número de linha no CSV"],
            ["dataHora", "string", null, "Data e hora no formato original"],
            ["estado", "string", null, "Estado do pedido"],
            ["latenciaMs", "string", "ms", "Tempo de resposta, em milissegundos (vazio se rejeitado)"],
            ["linguagem", "string", null, "Linguagem do código enviado"],
            ["modeloId", "string", null, "Modelo pedido (ver modelos.csv)"],
            ["motivoRejeicao", "string", null, "Se rejeitado: xsd_invalido, modelo_nao_autorizado, dados_confidenciais ou orcamento_esgotado"],
            ["pedidoId", "string", null, "Identificador do pedido"],
            ["projetoId", "string", null, "Identificador do projeto (P01…)"],
            ["resumo", "string", null, "Resumo, em texto livre, do que foi pedido"],
            ["templateVersao", "string", null, "Versão do template de prompt usada"],
            ["tipoTarefa", "string", null, "correcao, refatorizacao, testes, explicacao ou seguranca"],
            ["tokensInput", "string", "tokens", "Tokens de entrada (vazio se rejeitado; 0 se servido pela cache)"],
            ["tokensOutput", "string", "tokens", "Tokens de saída (vazio se rejeitado; 0 se servido pela cache)"],
            ["userId", "string", null, "Programador (ver utilizadores.csv)"]
        ]],
        ["bronze_programadores", "CSV de programadores", "Valores originais de programadores com identificação da linha de origem.", "bronze", "linha do CSV", [], [
            ["_id", "string", null, "Chave por linha do CSV"],
            ["_ingestao", "object", null, "Origem e instante de importação"],
            ["_ingestao.carregadoEm", "date", null, "Instante de ingestão"],
            ["_ingestao.ficheiro", "string", null, "Nome do CSV original"],
            ["_ingestao.linha", "int", null, "Número de linha no CSV"],
            ["dataEntrada", "string", null, "Data de entrada na empresa"],
            ["email", "string", null, "Email profissional"],
            ["equipaId", "string", null, "Equipa responsável (ver equipas.csv)"],
            ["nome", "string", null, "Nome da entidade"],
            ["perfil", "string", null, "Perfil: estagiario, junior, pleno ou senior"],
            ["userId", "string", null, "Programador (ver utilizadores.csv)"]
        ]],
        ["bronze_projetos", "CSV de projetos", "Valores originais de projetos com identificação da linha de origem.", "bronze", "linha do CSV", [], [
            ["_id", "string", null, "Chave por linha do CSV"],
            ["_ingestao", "object", null, "Origem e instante de importação"],
            ["_ingestao.carregadoEm", "date", null, "Instante de ingestão"],
            ["_ingestao.ficheiro", "string", null, "Nome do CSV original"],
            ["_ingestao.linha", "int", null, "Número de linha no CSV"],
            ["classificacaoDados", "string", null, "Classificação dos dados do projeto: publico, interno ou confidencial"],
            ["equipaId", "string", null, "Equipa responsável (ver equipas.csv)"],
            ["linguagemPrincipal", "string", null, "Linguagem principal do projeto"],
            ["nome", "string", null, "Nome da entidade"],
            ["projetoId", "string", null, "Identificador do projeto (P01…)"]
        ]],
        ["bronze_templates", "CSV de templates", "Valores originais de templates com identificação da linha de origem.", "bronze", "linha do CSV", [], [
            ["_id", "string", null, "Chave por linha do CSV"],
            ["_ingestao", "object", null, "Origem e instante de importação"],
            ["_ingestao.carregadoEm", "date", null, "Instante de ingestão"],
            ["_ingestao.ficheiro", "string", null, "Nome do CSV original"],
            ["_ingestao.linha", "int", null, "Número de linha no CSV"],
            ["dataInicio", "string", null, "Data a partir da qual a versão está disponível"],
            ["descricao", "string", null, "Descrição do recurso"],
            ["templateId", "string", null, "Identificador do template"],
            ["tipoTarefa", "string", null, "correcao, refatorizacao, testes, explicacao ou seguranca"],
            ["versao", "string", null, "Versão do template"]
        ]],
        ["landing_csv", "Importação CSV", "Linhas de entrada antes da separação por entidade.", "landing", "ficheiro e linha", [], [
            ["_id", "string", null, "Chave por ficheiro e linha"],
            ["dados", "object", null, "Valores originais da linha"],
            ["ficheiro", "string", null, "Nome do CSV original"],
            ["linha", "int", null, "Número de linha no CSV"]
        ]],
        ["op_cache", "API · cache", "Respostas reutilizáveis e respetivo uso.", "operacional", "chave de cache", [], [
            ["_id", "string", null, "Chave por chave de cache"],
            ["criadaEm", "date", null, "Criação da entrada de cache"],
            ["custoEUR", "double", "EUR", "Custo de utilização do modelo"],
            ["linguagem", "string", null, "Linguagem do código enviado"],
            ["missao", "string", null, "Tipo de tarefa solicitada"],
            ["modelo", "string", null, "Modelo de IA solicitado"],
            ["resposta", "string", null, "Resposta do modelo ou da cache"],
            ["solicitacaoOrigem", "string", null, "Pedido que originou a resposta"],
            ["templateVersao", "int", null, "Versão do template de prompt usada"],
            ["tokensEntrada", "int", "tokens", "Tokens de entrada"],
            ["tokensSaida", "int", "tokens", "Tokens de saída"],
            ["ultimoUsoEm", "date|null", null, "Última reutilização"],
            ["usos", "int", null, "Reutilizações da resposta"]
        ]],
        ["op_equipas", "API · equipas", "Orçamento e autorização de modelos.", "operacional", "equipa", [], [
            ["_id", "string", null, "Chave por equipa"],
            ["departamento", "string", null, "Departamento a que pertence"],
            ["modelosAutorizados", "array", null, "Modelos permitidos à equipa"],
            ["nome", "string", null, "Nome da entidade"],
            ["orcamentoMensalEUR", "double", "EUR", "Orçamento mensal para utilização de IA, em euros"]
        ]],
        ["op_modelos", "API · modelos", "Preços e limites de utilização.", "operacional", "modelo", [], [
            ["_id", "string", null, "Chave por modelo"],
            ["contextoMaxTokens", "int", "tokens", "Número máximo de tokens de entrada aceites"],
            ["fornecedor", "string", null, "Fornecedor do modelo"],
            ["latenciaMediaMs", "int", "ms", "Latência média de resposta, em milissegundos"],
            ["nivelSensibilidade", "int", null, "Valor ordinal do limite de sensibilidade"],
            ["nome", "string", null, "Nome da entidade"],
            ["preco", "object", null, "Tarifas de entrada e saída"],
            ["preco.entradaPorMilhaoEUR", "double", "EUR/1M tokens", "Preço de entrada por milhão de tokens"],
            ["preco.saidaPorMilhaoEUR", "double", "EUR/1M tokens", "Preço de saída por milhão de tokens"],
            ["sensibilidadeMax", "string", null, "Limite de sensibilidade permitido"]
        ]],
        ["op_programadores", "API · programadores", "Perfil e associação à equipa.", "operacional", "programador", [], [
            ["_id", "string", null, "Chave por programador"],
            ["dataEntrada", "date", null, "Data de entrada na empresa"],
            ["email", "string", null, "Email profissional"],
            ["equipa", "string", null, "Equipa associada"],
            ["nome", "string", null, "Nome da entidade"],
            ["perfil", "string", null, "Perfil: estagiario, junior, pleno ou senior"]
        ]],
        ["op_projetos", "API · projetos", "Equipa, linguagem e sensibilidade.", "operacional", "projeto", [], [
            ["_id", "string", null, "Chave por projeto"],
            ["equipa", "string", null, "Equipa associada"],
            ["linguagemPrincipal", "string", null, "Linguagem principal do projeto"],
            ["nome", "string", null, "Nome da entidade"],
            ["sensibilidade", "string", null, "Nível de proteção dos dados"]
        ]],
        ["op_saldos", "API · saldos", "Consumo operacional mensal.", "operacional", "equipa e mês", [], [
            ["_id", "string", null, "Chave por equipa e mês"],
            ["atualizadoEm", "date", null, "Instante de atualização"],
            ["custoEUR", "double", "EUR", "Custo de utilização do modelo"],
            ["equipa", "string", null, "Equipa associada"],
            ["mes", "string", null, "Mês UTC em AAAA-MM"],
            ["orcamentoEUR", "double", "EUR", "Limite mensal da equipa"],
            ["pedidos", "int", null, "Pedidos do grupo"],
            ["tokensEntrada", "int", "tokens", "Tokens de entrada"],
            ["tokensSaida", "int", "tokens", "Tokens de saída"],
            ["ultima", "date", null, "Última solicitação contabilizada"]
        ]],
        ["op_solicitacoes", "API · solicitacoes", "Pedidos recebidos pela API, incluindo recusas.", "operacional", "solicitação", [], [
            ["_id", "string|objectId", null, "Chave por solicitação"],
            ["chaveCache", "string|null", null, "Chave de reutilização da resposta"],
            ["consumo", "object|null", null, "Tokens, custo e latência"],
            ["conteudo", "object|null", null, "Dados transformados a partir do XML"],
            ["errosValidacao", "array", null, "Problemas na validação do pedido"],
            ["estado", "string", null, "Estado do pedido"],
            ["motivoRejeicao", "string|null", null, "Motivo da rejeição do pedido, se aplicável"],
            ["recebidaEm", "date", null, "Receção da solicitação"],
            ["resposta", "string|null", null, "Resposta do modelo ou da cache"],
            ["xmlOriginal", "string", null, "Mensagem XML original"]
        ]],
        ["op_templates", "API · templates", "Versões de instruções por missão.", "operacional", "versão de template", [], [
            ["_id", "string", null, "Chave por versão de template"],
            ["descricao", "string", null, "Descrição do recurso"],
            ["emVigorDesde", "date", null, "Início de vigência"],
            ["missao", "string", null, "Tipo de tarefa solicitada"],
            ["versao", "int", null, "Versão do template"]
        ]],
        ["op_veredictos", "API · veredictos", "Avaliações submetidas à API e validação.", "operacional", "solicitação avaliada", [], [
            ["_id", "string", null, "Chave por solicitação avaliada"],
            ["aceite", "bool", null, "Veredicto admitido pela API"],
            ["conteudo", "object", null, "Dados transformados a partir do XML"],
            ["motivoRecusa", "string|null", null, "Razão da recusa do veredicto"],
            ["recebidoEm", "date", null, "Receção do veredicto"],
            ["xmlOriginal", "string", null, "Mensagem XML original"]
        ]],
        ["ouro_cache_mes", "Utilização da cache", "Taxa daCache / pedidos e poupanças estimadas.", "ouro", "mês", ["Q9"], [
            ["_id", "string", null, "Mês UTC em AAAA-MM"],
            ["custoPoupadoEUR", "double", "EUR", "Custo estimado poupado pela cache"],
            ["daCache", "int", null, "Pedidos servidos pela cache"],
            ["pedidos", "int", null, "Pedidos do grupo"],
            ["semEstimativa", "int", null, "Casos sem média de referência"],
            ["tokensPoupados", "double", "tokens", "Tokens estimados poupados pela cache"]
        ]],
        ["ouro_consumo_programador_dia", "Consumo diário", "Base para ordenar autores pelo consumo do período. Perfil e equipa do último pedido do dia.", "ouro", "programador e dia", ["Q5"], [
            ["_id", "object", null, "Chave por programador e dia"],
            ["_id.dia", "string", null, "Data UTC em AAAA-MM-DD"],
            ["_id.programador", "string", null, "Autor do pedido"],
            ["custoEUR", "double|int", "EUR", "Custo de utilização do modelo"],
            ["equipa", "string", null, "Equipa associada"],
            ["perfil", "string", null, "Perfil: estagiario, junior, pleno ou senior"],
            ["tokens", "int", "tokens", "Total de tokens de entrada e saída"]
        ]],
        ["ouro_desempenho_modelo", "Desempenho dos modelos", "Aceitação, custo por aceitação e sucesso dos testes. Somar antes de dividir.", "ouro", "modelo, missão, linguagem e mês", ["Q3", "Q4", "Q8"], [
            ["_id", "object", null, "Chave por modelo, missão, linguagem e mês"],
            ["_id.linguagem", "string|null", null, "Linguagem do código enviado"],
            ["_id.mes", "string", null, "Mês UTC em AAAA-MM"],
            ["_id.missao", "string|null", null, "Tipo de tarefa solicitada"],
            ["_id.modelo", "string|null", null, "Modelo de IA solicitado"],
            ["aceites", "int", null, "Aceites sem alterações"],
            ["aceitesComAlteracoes", "int", null, "Aceites após alterações"],
            ["avaliados", "int", null, "Pedidos com veredicto"],
            ["custoEUR", "double|int", "EUR", "Custo de utilização do modelo"],
            ["testesGerados", "int", null, "Total de testes gerados"],
            ["testesPassaram", "int", null, "Total de testes bem-sucedidos"]
        ]],
        ["ouro_procura_diaria", "Procura diária", "Volume de pedidos em todos os estados.", "ouro", "dia, missão, linguagem e projeto", ["Q2"], [
            ["_id", "object", null, "Chave por dia, missão, linguagem e projeto"],
            ["_id.dia", "string", null, "Data UTC em AAAA-MM-DD"],
            ["_id.linguagem", "string|null", null, "Linguagem do código enviado"],
            ["_id.missao", "string|null", null, "Tipo de tarefa solicitada"],
            ["_id.projeto", "string|null", null, "Projeto associado"],
            ["pedidos", "int", null, "Pedidos do grupo"]
        ]],
        ["ouro_procura_horaria", "Procura horária", "Latência média calculada por somaLatenciaMs / respondidos.", "ouro", "dia e hora UTC", ["Q7"], [
            ["_id", "object", null, "Chave por dia e hora UTC"],
            ["_id.dia", "string", null, "Data UTC em AAAA-MM-DD"],
            ["_id.hora", "int", null, "Hora UTC entre 0 e 23"],
            ["pedidos", "int", null, "Pedidos do grupo"],
            ["respondidos", "int", null, "Pedidos com latência numérica, incluindo cache"],
            ["somaLatenciaMs", "int", "ms", "Soma das latências medidas"]
        ]],
        ["ouro_rejeicoes_semana", "Rejeições semanais", "Consumo evitado estimado por modelo e missão.", "ouro", "motivo, equipa e semana ISO", ["Q6"], [
            ["_id", "object", null, "Chave por motivo, equipa e semana ISO"],
            ["_id.equipa", "string|null", null, "Equipa associada"],
            ["_id.motivo", "string|null", null, "Causa de rejeição quando aplicável"],
            ["_id.semanaIso", "string", null, "Ano e semana ISO"],
            ["custoEvitadoEUR", "double|int", "EUR", "Custo estimado evitado pela rejeição"],
            ["pedidos", "int", null, "Pedidos do grupo"],
            ["semEstimativa", "int", null, "Sem média de referência ou sem confirmação de que a chamada foi evitada"],
            ["tokensEvitadosEstimados", "double|int", "tokens", "Tokens estimados para rejeições anteriores à chamada ao modelo"]
        ]],
        ["ouro_saldo_equipa_mes", "Orçamento mensal", "Consumo face ao orçamento. Alerta acima de 80%.", "ouro", "equipa e mês", ["Q1"], [
            ["_id", "object", null, "Chave por equipa e mês"],
            ["_id.equipa", "string|null", null, "Equipa associada"],
            ["_id.mes", "string", null, "Mês UTC em AAAA-MM"],
            ["acima80", "bool|null", null, "Consumo superior a 80% do orçamento"],
            ["custoEUR", "double", "EUR", "Custo de utilização do modelo"],
            ["orcamentoEUR", "double|null", "EUR", "Limite mensal da equipa"],
            ["percentagemOrcamento", "double|null", "%", "Fração do orçamento consumida em percentagem"],
            ["tokens", "int", "tokens", "Total de tokens de entrada e saída"]
        ]],
        ["ouro_templates_missao", "Desempenho dos templates", "Tokens por pedido e aceitação por avaliação.", "ouro", "missão e versão", ["Q10"], [
            ["_id", "object", null, "Chave por missão e versão"],
            ["_id.missao", "string|null", null, "Tipo de tarefa solicitada"],
            ["_id.templateVersao", "int|null", null, "Versão do template de prompt usada"],
            ["aceitesTotal", "int", null, "Aceites com ou sem alterações"],
            ["avaliados", "int", null, "Pedidos com veredicto"],
            ["pedidos", "int", null, "Pedidos do grupo"],
            ["somaTokens", "int", "tokens", "Total de tokens de entrada e saída"]
        ]],
        ["prata_solicitacoes", "Solicitações integradas", "Histórico e API normalizados com consumo e veredicto.", "prata", "solicitação", [], [
            ["_id", "string|objectId", null, "Chave por solicitação"],
            ["consumo", "object", null, "Tokens, custo e latência"],
            ["consumo.custoEUR", "double|null", "EUR", "Custo de utilização do modelo"],
            ["consumo.latenciaMs", "int|null", "ms", "Tempo de resposta, em milissegundos (vazio se rejeitado)"],
            ["consumo.tokensEntrada", "int|null", "tokens", "Tokens de entrada"],
            ["consumo.tokensSaida", "int|null", "tokens", "Tokens de saída"],
            ["equipa", "object", null, "Equipa associada"],
            ["equipa.id", "string|null", null, "Identificador da entidade"],
            ["equipa.nome", "string|null", null, "Nome da entidade"],
            ["estado", "string", null, "Estado do pedido"],
            ["instante", "date", null, "Data e hora do pedido"],
            ["linguagem", "string|null", null, "Linguagem do código enviado"],
            ["missao", "string|null", null, "Tipo de tarefa solicitada"],
            ["modelo", "object", null, "Modelo de IA solicitado"],
            ["modelo.id", "string|null", null, "Identificador da entidade"],
            ["modelo.nome", "string|null", null, "Nome da entidade"],
            ["motivoRejeicao", "null|string", null, "Motivo da rejeição do pedido, se aplicável"],
            ["origem", "string", null, "Canal de entrada, CSV ou API"],
            ["programador", "object", null, "Autor do pedido"],
            ["programador.id", "string|null", null, "Identificador da entidade"],
            ["programador.perfil", "string|null", null, "Perfil: estagiario, junior, pleno ou senior"],
            ["projeto", "object", null, "Projeto associado"],
            ["projeto.id", "string|null", null, "Identificador da entidade"],
            ["projeto.nome", "string|null", null, "Nome da entidade"],
            ["resumo", "string|null", null, "Resumo, em texto livre, do que foi pedido"],
            ["templateVersao", "int|null", null, "Versão do template de prompt usada"],
            ["tempo", "object", null, "Dimensões de calendário em UTC"],
            ["tempo.dia", "string", null, "Data UTC em AAAA-MM-DD"],
            ["tempo.diaSemana", "int", null, "Dia ISO de segunda (1) a domingo (7)"],
            ["tempo.hora", "int", null, "Hora UTC entre 0 e 23"],
            ["tempo.mes", "string", null, "Mês UTC em AAAA-MM"],
            ["tempo.semanaIso", "string", null, "Ano e semana ISO"],
            ["veredicto", "null|object", null, "Avaliação associada se existir"],
            ["veredicto.avaliadoEm", "date|null", null, "Instante da avaliação"],
            ["veredicto.desfecho", "string|null", null, "Resultado da avaliação pelo programador"],
            ["veredicto.testes", "object|null", null, "Resultados de testes"],
            ["veredicto.testes.gerados", "int|null", null, "Testes gerados"],
            ["veredicto.testes.passaram", "int|null", null, "Testes bem-sucedidos"]
        ]],
        ["quarentena_registos", "Quarentena", "Problemas detetados antes da integração na Prata.", "quarentena", "linha original inválida", [], [
            ["_id", "string", null, "Chave por linha original inválida"],
            ["colecaoOrigem", "string", null, "Coleção Bronze de origem"],
            ["detetadoEm", "date", null, "Instante de deteção dos problemas"],
            ["problemas", "array", null, "Anomalias identificadas"],
            ["registo", "object", null, "Cópia da linha sinalizada"]
        ]],
        ["sem_catalogo", "Catálogo", "Metadados inspirados em DCAT para interpretar as coleções.", "semantica", "coleção", [], [
            ["_id", "string", null, "Chave por coleção"],
            ["camada", "string", null, "Etapa da arquitetura"],
            ["campos", "array", null, "Dicionário dos campos"],
            ["descricao", "string", null, "Descrição do recurso"],
            ["grao", "string", null, "Significado de um documento"],
            ["perguntas", "array", null, "Consultas diretamente suportadas"],
            ["titulo", "string", null, "Nome legível"],
            ["ultimaExecucao", "string|null", null, "Última atividade concluída que gerou esta coleção"]
        ]],
        ["sem_proveniencia", "Proveniência", "Atividades de transformação inspiradas em PROV-O.", "semantica", "execução de script", [], [
            ["_id", "string", null, "Chave por execução de script"],
            ["agente", "string", null, "Responsável pela execução"],
            ["destinosPrevistos", "array", null, "Saídas previstas"],
            ["entradas", "object", null, "Contagens por origem"],
            ["erro", "string", null, "Tipo de falha se aplicável"],
            ["estado", "string", null, "Em curso, concluída ou falhada"],
            ["execucaoPrata", "string|null", null, "Atividade da Prata usada pela Ouro no lote. Ausente no histórico antigo."],
            ["gerou", "array", null, "Coleções produzidas com sucesso"],
            ["iniciadaEm", "date", null, "Início da atividade"],
            ["registosEscritos", "int|null", null, "Grupos materializados"],
            ["registosLidos", "int", null, "Volume da fonte principal"],
            ["saidas", "object", null, "Contagens por destino"],
            ["script", "string", null, "Script executado"],
            ["terminadaEm", "date|null", null, "Fim da atividade"],
            ["tipo", "string", null, "Tipo da atividade"],
            ["usou", "array", null, "Coleções consultadas"]
        ]],
        ["sem_qualidade", "Qualidade", "Medições inspiradas em DQV com numerador e denominador.", "semantica", "execução, alvo, métrica e motivo", [], [
            ["_id", "object", null, "Chave por execução, alvo, métrica e motivo"],
            ["alvo", "string", null, "Coleção medida"],
            ["calculadaEm", "date", null, "Instante de medição"],
            ["denominador", "int", null, "População de referência"],
            ["dimensao", "string", null, "Dimensão de qualidade"],
            ["execucao", "string", null, "Execução de referência"],
            ["metrica", "string", null, "Indicador de qualidade"],
            ["motivo", "string|null", null, "Causa de rejeição quando aplicável"],
            ["numerador", "int", null, "Casos observados"],
            ["unidade", "string", null, "Unidade da medição"],
            ["valor", "int|double", "%", "Percentagem calculada"]
        ]],
        ];
    }
})();
