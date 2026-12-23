# Farol | Qualidade dos dados históricos

## Resultado da carga de 23 de dezembro de 2026

Os sete ficheiros forneceram 38 735 linhas de dados. A validação cruzou os 24 235 pedidos com as 14 417 avaliações. As restantes 83 linhas descrevem equipas, modelos, programadores, projetos e templates. São dados de referência e não entram no denominador dos pedidos ou das avaliações.

| Origem | Linhas na Bronze | Linhas em quarentena | Linhas elegíveis para a Prata |
|---|---:|---:|---:|
| Pedidos | 24 235 | 107 | 24 128 |
| Avaliações | 14 417 | 129 | 14 288 |
| Total destas duas fontes | 38 652 | 236 | 38 416 |

Na Prata, cada avaliação válida ficará embebida no respetivo pedido. Por isso, 38 416 é o número de linhas de origem elegíveis, não o número de documentos finais. O histórico CSV deverá dar origem a 24 128 solicitações, antes de integrar a API.

## Tratamento dos dados para a secção 2.3 do relatório

A Bronze guarda as linhas tal como chegaram. O identificador inclui o ficheiro e o número da linha, o que permite distinguir cópias do mesmo pedido. O processamento conserva o primeiro exemplar por ordem da linha no CSV. Nos dados fornecidos, as 25 cópias adicionais são idênticas aos originais.

| Ficheiro | Problema | Ocorrências | Decisão |
|---|---|---:|---|
| pedidos.csv | Identificador repetido | 25 | Separar as cópias adicionais. |
| pedidos.csv | Programador em falta | 46 | Não atribuir o pedido a um utilizador sem evidência. |
| pedidos.csv | Tokens de saída negativos | 36 | Não estimar um custo a partir de uma contagem impossível. |
| avaliacoes.csv | Pedido inexistente | 15 | Preservar a avaliação para investigação. |
| avaliacoes.csv | Pedido de origem inválido | 54 | Impedir que a avaliação entre na análise sem um pedido válido. |
| avaliacoes.csv | Mais testes aprovados do que gerados | 46 | Excluir a avaliação das métricas sem alterar os valores. |
| avaliacoes.csv | Missão de testes sem balanço | 11 | Separar a avaliação incompleta. |
| avaliacoes.csv | Balanço de testes noutra missão | 4 | Separar a avaliação incoerente. |

Uma avaliação está associada a um pedido em quarentena e também não apresenta o balanço exigido. Assim, os 237 motivos correspondem a 236 linhas. A coleção quarentena_registos preserva o documento original, a coleção de origem, todos os motivos e a data de deteção. Uma avaliação inválida não elimina um pedido válido. Uma rejeição pelo gateway é um resultado operacional legítimo e mantém-se na análise quando os restantes dados são válidos.

## Normalizações para a Prata

As regras foram aplicadas na validação sem alterar a Bronze. A sua persistência nos documentos analíticos pertence à etapa seguinte.

| Campo | Ocorrências nas linhas originais | Ocorrências em pedidos elegíveis | Regra |
|---|---:|---:|---|
| dataHora | 102 | 101 | Aceitar também dia/mês/ano hora:minuto. Assumir UTC para datas sem fuso e segundos zero quando omitidos. |
| linguagem | 233 | 233 | Uniformizar as letras em minúsculas. |
| tipoTarefa | 63 | 62 | Converter Correção, refactor e Testes em correcao, refatorizacao e testes. |

Há sobreposição entre correções. Dos pedidos elegíveis, 394 requerem pelo menos uma das três normalizações. Os valores vazios de tokens e latência dos pedidos rejeitados significam ausência de consumo medido. Não os confundir com os zeros registados nos pedidos servidos pela cache.

## Execução e verificação

Executar após a carga inicial e a Bronze, antes da construção da Prata. Na raiz do projeto, numa sessão mongosh ligada à base pei, usar:

~~~javascript
load("medallion/02-quarentena.js")
db.quarentena_registos.aggregate([
  { $group: { _id: "$colecaoOrigem", linhas: { $sum: 1 }, motivos: { $sum: { $size: "$problemas" } } } }
])
~~~

O script usa $unionWith e $group para relacionar documentos pelo pedidoId. O operador $top escolhe a primeira linha do pedido. O $lookup recupera a linha original para as exceções. O $merge mantém o primeiro registo de cada linha em quarentena e a data de deteção. Uma nova execução pressupõe os mesmos CSV imutáveis e as mesmas regras. Se as regras mudarem, é necessário reconciliar as entradas anteriores, porque keepExisting não remove nem atualiza exceções antigas.

A Prata deve excluir por _id de origem (ficheiro e linha), nunca apenas por pedidoId. Caso contrário, o exemplar válido de um pedido duplicado seria excluído juntamente com a cópia.
