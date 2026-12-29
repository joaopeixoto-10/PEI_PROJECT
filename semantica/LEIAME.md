# Camada semântica

Scripts `mongosh` que produzem os documentos de proveniência (PROV-O), qualidade (DQV) e catálogo, executados no fim de cada processamento Medallion.

## Proveniência no Farol

Na raiz do projeto, usar mongosh ligado a pei. Executar um lote de cada vez com as origens estáveis.

- O lote periódico continua a ser medallion/run-all.js. Em gravação, passa o identificador da Prata à Ouro. A Ouro guarda essa referência em execucaoPrata. A validação cruza as atividades, o volume, a ordem temporal e o catálogo.
- semantica/atividade.js regista o início, as entradas, os destinos previstos e o resultado de cada transformação acompanhada. registosLidos mede o volume lógico das coleções principais e registosEscritos conta documentos materializados, incluindo substituições. Uma falha pode deixar resultados parciais. Uma interrupção abrupta pode deixar uma atividade em curso.
- semantica/rastrear.js consulta a origem de R000684 por omissão. Para outro pedido CSV, definir PEI_PEDIDO. A consulta exclui linhas em quarentena pela chave original e identifica o grupo de equipa e mês da Q1. É uma reconstrução sobre os dados atuais, com os CSV imutáveis. Não é uma cópia histórica dos documentos.
- Os lotes antigos mantêm os dados originais. Uma execução isolada da Ouro sem referência conhecida guarda null. A execução direta de scripts individuais pode deixar o catálogo desatualizado. Preferir o lote periódico.
- Apenas em instalações novas, depois de 00-importacao.ps1 -Importar, usar medallion/lote-inicial.js em vez de executar manualmente 01-bronze, 01-operacionais e 02-quarentena. A opção PEI_CARGA_INICIAL=1 ativa as três transformações e prepara coleções vazias da API. Por omissão só diagnostica. Remover a variável no fim. A importação PowerShell anterior não é registada como uma nova atividade.
- Na instalação nova, continuar com a primeira Prata, a Ouro em gravação, os índices e depois run-all em gravação. O lote periódico não repete a carga inicial.
