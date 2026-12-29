# Farol | Modelo documental e índices

## Como se organiza a informação

| Camada | O que representa cada documento | Justificação e custo |
|---|---|---|
| Landing e Bronze | Uma linha identificada pelo ficheiro e pela linha | Preserva a origem e permite separar duplicados antes de usar o identificador de negócio. Mantém uma cópia dos dados brutos. |
| Quarentena | Uma linha sinalizada com os problemas encontrados | Conserva evidência para auditoria. As rejeições válidas de negócio continuam na Prata. |
| Operacional | Entidades com ciclo de vida próprio | As solicitações e os veredictos chegam em momentos diferentes. O identificador da solicitação liga os documentos. Equipas e modelos são partilhados e consultados por referência. |
| Prata | Uma solicitação com consumo, contexto e até um veredicto | A incorporação de subdocumentos de tamanho limitado facilita as leituras conjuntas. Repete alguns dados de referência e exige novo processamento quando chegam avaliações. |
| Ouro | Um grupo por combinação de dimensões | O padrão Computed antecipa cálculos. Por exemplo, a Q5 agrega por programador e dia antes de calcular o ranking do período. Exige espaço e atualização periódica. |
| Semântica | Uma atividade, uma medição ou uma descrição de coleção | As referências preservam a ligação ao histórico. Os campos do catálogo são incorporados numa lista limitada pelo esquema. |

Uma equipa pode ter muitos pedidos. Guardar todos num array na equipa faria o documento crescer sem limite. Cada pedido mantém a sua identidade. Já o veredicto integrado na Prata é opcional e singular. A API valida a avaliação antes da integração. O modelo híbrido combina referências para entidades partilhadas, incorporação para dados consultados em conjunto e agregados materializados para análise.

## Hipóteses a testar

| Coleção | Chave proposta | Leitura em causa |
|---|---|---|
| ouro_procura_diaria | _id.dia ascendente | Q2, seleção de dias antes de agrupar |
| ouro_consumo_programador_dia | _id.dia ascendente | Q5, seleção de dias antes da soma por autor |
| op_solicitacoes | conteudo.equipa e recebidaEm ascendentes | Igualdade por equipa seguida de intervalo mensal UTC no cálculo de saldos |
| op_solicitacoes | chaveCache ascendente | Igualdade na recomposição dos efeitos da cache, incluindo reutilizações da mesma chave |

O índice automático sobre _id serve a igualdade pela chave completa. Uma pesquisa pelo subcampo _id.dia precisa de um índice próprio para uma pesquisa seletiva. O índice de chaveCache em op_solicitacoes não deve ser único. A pesquisa direta em op_cache usa o seu próprio _id. Índices adicionais ocupam espaço e aumentam o trabalho de escrita.

## Evidência de execução no Atlas em 29/12/2026

O script 04-indices.js comparou os mesmos filtros entre 8 e 14 de janeiro de 2026, incluindo o dia 8 e excluindo o dia 15. Os resultados de explain("executionStats") dizem respeito ao filtro de período, antes dos agrupamentos finais da API.

| Teste | Plano | Documentos examinados | Chaves examinadas | Devolvidos | Tempo |
|---|---|---:|---:|---:|---:|
| Q2 antes | COLLSCAN | 10 969 | 0 | 422 | 6 ms |
| Q2 depois | IXSCAN q2_dia e FETCH | 422 | 422 | 422 | 1 ms |
| Q5 antes | COLLSCAN | 5 983 | 0 | 237 | 3 ms |
| Q5 depois | IXSCAN q5_dia e FETCH | 237 | 237 | 237 | 1 ms |

A redução de documentos examinados foi de 96,15% na Q2 e 96,04% na Q5. Cálculo em percentagem por 100 × (1 − depois / antes). A contagem devolvida manteve-se. O IXSCAN localiza chaves e o FETCH recupera os documentos. Os tempos são observações de uma execução e variam com a carga e a cache. Para períodos amplos o otimizador pode preferir a leitura integral.

Em op_solicitacoes, o plano passou de COLLSCAN para IXSCAN com FETCH nos testes op_equipa_recebida e op_chave_cache. Ambos devolveram zero documentos. Falta medir com pedidos representativos e confirmar as consultas finais da API. O script testa os filtros sem executar os efeitos de escrita.
