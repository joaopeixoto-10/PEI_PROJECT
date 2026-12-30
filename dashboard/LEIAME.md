# Farol | Dashboard no MongoDB Atlas Charts

A pasta `pipelines/` tem a pipeline de cada gráfico, pronta a colar na barra **Query** do Atlas Charts.
Todas leem as coleções `ouro_` e `sem_` da base `pei`. O `$lookup` não é usado, porque a barra Query não o aceita.
A dashboard foi criada no Atlas do grupo a 30/12/2026, com o nome `Farol` e 17 visualizações.

`Farol.charts` é a dashboard completa, exportada do Charts.

## Importar a dashboard

1. No Charts, abrir a seta ao lado de **Add Dashboard** e escolher **Import dashboard from file**.
2. Escolher `Farol.charts` e carregar em **Next**.
3. Ligar cada coleção à base `pei` do cluster (no lápis de cada linha, **Connect now**) e guardar.

As secções seguintes descrevem cada gráfico e permitem refazê-lo à mão.

## Antes de começar

1. Ter acesso ao projeto do Atlas onde está a base `pei`.
2. Confirmar que o último lote foi executado com `_prov` (ver `medallion/LEIAME.md`, secção 5).

## Criar cada gráfico

1. No Atlas, abrir **Visualization** no menu lateral e criar uma dashboard com o nome `Farol`.
2. **Add Chart** e escolher a coleção indicada na tabela.
3. Colar a pipeline na barra **Query** e carregar em **Apply**.
4. Escolher o tipo de gráfico e arrastar os campos para os eixos indicados.
5. Se o Charts agrupar valores numéricos ou datas no eixo X (*Binning*), desligar essa opção.
6. Dar o título e guardar.

As pipelines já devolvem um valor por ponto. Por isso, a agregação do eixo pode ficar em SUM.

## Indicadores

| Título | Coleção | Pipeline | Tipo | Campo |
|---|---|---|---|---|
| Pedidos | `ouro_cache_mes` | nenhuma | Number | SUM de `pedidos` |
| Custo total | `ouro_saldo_equipa_mes` | nenhuma | Number | SUM de `custoEUR` |
| Aceitação | `ouro_desempenho_modelo` | 04 | Number | `taxaAceitacao` |
| Da cache | `ouro_cache_mes` | 05 | Number | `percentagemCache` |

## Contexto da camada semântica

| Título | Coleção | Pipeline | Tipo | Campos |
|---|---|---|---|---|
| Última atualização e origem | `sem_proveniencia` | 01 | Data Table | `atualizadoEm`, `script`, `pedidosLidos` |
| Qualidade dos dados | `sem_qualidade` | 02 | Data Table | `indicador`, `casos`, `total`, `percentagem` |
| O que mede cada indicador | `sem_catalogo` | 03 | Data Table | `ordem`, `indicador`, `descricao`, `unidades`, `colecao` |

## Gráficos

| Título | Coleção | Pipeline | Tipo | Eixos |
|---|---|---|---|---|
| Q1. Que equipas gastam mais de 80% do orçamento? | `ouro_saldo_equipa_mes` | 06 | Heatmap | X `mes`, Y `equipa`, Intensity `percentagemOrcamento` |
| Q2. Em que linguagens e tarefas se usa mais a IA? | `ouro_procura_diaria` | 07 | Stacked Bar | Y `linguagem`, X `pedidos`, Series `tarefa` |
| Q3 e Q8. Que modelos dão melhores respostas? (%) | `ouro_desempenho_modelo` | 08 | Grouped Column | X `modelo`, Y `percentagem`, Series `indicador` |
| Q4. Quanto custa uma resposta aceite? (cêntimos) | `ouro_desempenho_modelo` | 09 | Grouped Column | X `tarefa`, Y `centimosPorAceite`, Series `modelo` |
| Q5. Quem consome mais tokens? (10 primeiros) | `ouro_consumo_programador_dia` | 10 | Bar | Y `programador` (ordenar por valor), X `tokens` |
| Q6. Porque são rejeitados os pedidos em cada semana? | `ouro_rejeicoes_semana` | 11 | Stacked Column | X `semana`, Y `pedidos`, Series `motivo` |
| Q7. A que horas há mais pedidos? (UTC) | `ouro_procura_horaria` | 12 | Column | X `hora`, Y `pedidos` |
| Q7. A latência muda ao longo do dia? (ms) | `ouro_procura_horaria` | 12 | Line | X `hora`, Y `latenciaMediaMs`, eixo a começar em 0 |
| Q9. Que percentagem dos pedidos responde a cache? | `ouro_cache_mes` | 13 | Line | X `mes`, Y `percentagemCache` |
| Q10. A versão 2 do template é mais aceite? (%) | `ouro_templates_missao` | 14 | Grouped Column | X `tarefa`, Y `taxaAceitacao`, Series `versao` |

O título de cada gráfico é a pergunta a que responde (aula 12). Usar a mesma cor para cada modelo e para cada
tipo de tarefa em todos os gráficos.

Limites usados para não mostrar percentagens sobre amostras muito pequenas: a pipeline 08 só mostra um indicador
com 100 ou mais casos (o M3 tem um único pedido de testes avaliado) e a 09 só mostra modelos com 30 ou mais
respostas aceites nessa tarefa. A API devolve todos os casos.

## Filtros (opcional)

O Charts aplica os filtros da dashboard antes da pipeline da barra Query. Por isso, os filtros usam os campos
originais das coleções, e não os nomes que a pipeline devolve:

- Mês: `_id.mes` em `ouro_saldo_equipa_mes` e `ouro_desempenho_modelo`, e `_id` em `ouro_cache_mes`;
- Equipa: `_id.equipa` em `ouro_saldo_equipa_mes` e `ouro_rejeicoes_semana`, e `equipa` em `ouro_consumo_programador_dia`.

Os gráficos das outras coleções não têm estes campos e devem ignorar os filtros.

## Obter a ligação pública

1. Um *Project Owner* tem de ativar **Unauthenticated External Data Access** em cada coleção usada.
2. Na dashboard, **Share**, separador **Public**, ligar **Can view this dashboard**.
3. Abrir a ligação numa janela anónima e confirmar que todos os gráficos aparecem.
4. Colocar a ligação na capa e no capítulo 6 do relatório.

Depois de alterar a dashboard, voltar a exportá-la (**Export as .charts**) para `Farol.charts`.
