# Farol | Exportação da base de dados

Cópia da base `pei` do Atlas do grupo, com as 30 coleções (Landing, Bronze, operacionais, Prata, quarentena, Ouro e
camada semântica) e os índices.

| Ficheiro | Conteúdo |
|---|---|
| `colecoes/*.json` | Uma coleção por ficheiro e um documento por linha, em Extended JSON |
| `indices.json` | Índices de cada coleção, além do `_id` |
| `exportar.js` | Script usado para criar a cópia. Só faz leituras |
| `importar.js` | Repõe a cópia e os índices. Recusa uma base que já tenha coleções |

## Repor a base

1. Em `api`, executar `npm install` e criar o `.env` a partir do `.env.example`, com o `MONGODB_URI` de um servidor
   MongoDB 8.0 ou superior e `DB_NAME=pei`.
2. Na raiz do projeto, executar `node base-de-dados/importar.js`.
3. Arrancar a API (`npm start`, em `api`) e executar `node testar-analitica.js`.

Com esta cópia, a API funciona sem repetir a carga dos CSV. Para refazer todo o processo a partir dos CSV, seguir
`medallion/LEIAME.md`. A pasta `colecoes/` vai no ZIP da entrega, mas não no Git, por causa do tamanho.
