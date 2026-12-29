# Camada semântica

Scripts `mongosh` que produzem os documentos de proveniência (PROV-O), qualidade (DQV) e catálogo, executados no fim de cada processamento Medallion.

## Proveniência no Farol

Na raiz do projeto, usar mongosh ligado a pei. Executar um lote de cada vez com as origens estáveis.

- O lote periódico continua a ser medallion/run-all.js. Em gravação, passa o identificador da Prata à Ouro. A Ouro guarda essa referência em execucaoPrata. A validação cruza as atividades, o volume, a ordem temporal e o catálogo.
- semantica/atividade.js regista o início, as entradas, os destinos previstos e o resultado de cada transformação acompanhada. registosLidos mede o volume lógico das coleções principais e registosEscritos conta documentos materializados, incluindo substituições. Uma falha pode deixar resultados parciais. Uma interrupção abrupta pode deixar uma atividade em curso.
- semantica/rastrear.js consulta a origem de R000684 por omissão. Para outro pedido CSV, definir PEI_PEDIDO. A consulta exclui linhas em quarentena pela chave original e identifica o grupo de equipa e mês da Q1. É uma reconstrução sobre os dados atuais, com os CSV imutáveis. Não é uma cópia histórica dos documentos.
- Cada documento da Prata e da Ouro guarda `_prov.execucao`, uma referência a `sem_proveniencia._id`, e `_prov.geradoEm`, obtido com `$$NOW` na agregação. A Prata conserva as chaves do pedido e da avaliação em `_prov.pedido` e `_prov.avaliacao`. A origem indica se as chaves remetem para a Bronze ou para a API. A Ouro agrega vários pedidos, pelo que a chave do grupo e a atividade identificam o lote de entrada, sem copiar listas de pedidos.
- As 38 medições de completude cobrem o contrato de negócio. Os metadados técnicos são verificados separadamente em `05-validacao.js`. Repetir o lote atualiza as referências e as datas e mantém as mesmas chaves e medidas se as fontes forem iguais.
- O registo histórico de atividades é preservado. Na instalação existente, executar apenas o lote periódico. A instalação nova usa `00-importacao.ps1 -Importar` e `lote-inicial.js` segundo o [guia de execução](../medallion/LEIAME.md). As novas linhas de entrada referenciam a atividade de importação e a Bronze guarda essa ligação em `_ingestao`. As cargas antigas sem registo ficam sem essa referência.
