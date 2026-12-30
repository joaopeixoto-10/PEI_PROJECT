# Gateway de IA da NortecSoft (Farol) — trabalho prático de PEI

```
tp-pei/
├── mock-llm/            serviço web que simula o modelo de linguagem (fornecido, não alterar)
├── api/                 API do grupo
│   ├── app.js           configuração do Express, ligação ao MongoDB, rotas e documentação
│   ├── openapi.yaml     especificação da API (documentação em /docs)
│   ├── rotas/           um ficheiro por endpoint, carregado automaticamente
│   ├── pipelines/       pipelines MongoDB exportadas do Compass em JSON e importadas pelas rotas
│   ├── lib/             db.js (ligação ao MongoDB), xml.js (XSD e XSLT), llm.js (chamada ao modelo)
│   ├── xsd/  xslt/      vocabulário e conversões do grupo
│   ├── exemplos/        documentos XML de teste
│   └── pedidos.http     pedidos de teste (extensão REST Client do VS Code)
├── medallion/           scripts mongosh do processamento Medallion
├── semantica/           scripts mongosh da camada semântica
├── dashboard/           dashboard exportada (Farol.charts), pipelines dos gráficos e guia
├── base-de-dados/       exportação da base do Atlas e scripts para a repor
└── dados/               CSV e metadados para a carga inicial
```

As bibliotecas necessárias já estão no `package.json` e importadas nos ficheiros onde são usadas.

## Executar

Requisitos: Node.js 18 ou superior e uma base de dados MongoDB (Atlas ou local).

```
# 1. modelo (terminal 1)
cd mock-llm
npm install
npm start                      # http://localhost:4000

# 2. API (terminal 2)
cd api
npm install
cp .env.example .env           # Windows: copy .env.example .env   e preencher MONGODB_URI
npm run dev                    # http://localhost:3000   documentação: http://localhost:3000/docs
```

## O que está feito

| Parte | Ficheiros | Teste |
|---|---|---|
| Vocabulário XML | `api/xsd`, `api/xslt`, `api/exemplos` | `testar-xml.js`, `testar-versoes.js` |
| API de pedidos e avaliações | `rotas/post-pedidos.js`, `rotas/post-avaliacoes.js` | `testar-solicitacoes.js`, `testar-veredictos.js`, `testar-politicas.js`, `testar-cache.js`, `testar-ponta-a-ponta.js` |
| API analítica (Q1 a Q10) | `rotas/get-estatisticas-*.js`, `pipelines/q01-*.json` a `q10-*.json` | `testar-analitica.js`, `analise-complementar.js` |
| Medallion e índices | `medallion/` | `medallion/05-validacao.js` |
| Camada semântica | `semantica/` | `medallion/05-validacao.js` |
| Dashboard | `dashboard/` | ver `dashboard/LEIAME.md` |
| Exportação da base de dados | `base-de-dados/` | ver `base-de-dados/LEIAME.md` |

## Um ficheiro por endpoint e por pipeline

Cada endpoint fica num ficheiro da pasta `rotas` (por exemplo, `get-produtos-id.js` para `GET /produtos/{id}`),
que exporta um `express.Router()`. O `app.js` carrega todos os ficheiros da pasta: para acrescentar um endpoint
basta criar o ficheiro (e documentá-lo em `openapi.yaml`).

Cada pipeline fica num ficheiro JSON da pasta `pipelines`, no formato exportado pelo MongoDB Compass.
O endpoint importa o JSON e executa-o. Se tiver parâmetros, junta um `$match` ao início:

```js
// pipelines/pedidos-por-estado.json
[
  { "$match": {} },
  { "$group": { "_id": "$estado", "pedidos": { "$sum": 1 } } },
  { "$project": { "_id": 0, "estado": "$_id", "pedidos": 1 } },
  { "$sort": { "pedidos": -1 } }
]

// rotas/get-estatisticas-estados.js
const pipelinePedidosPorEstado = require("../pipelines/pedidos-por-estado.json");
const dia = {};
if (desde) dia.$gte = desde;
if (ate) dia.$lt = ate;
const filtro = Object.keys(dia).length ? { "tempo.dia": dia } : {};
const resultado = await obterBd().collection("prata_solicitacoes")
  .aggregate([{ $match: filtro }, ...pipelinePedidosPorEstado])
  .toArray();
```

## Exemplo: validar XML com XSD e converter em JSON com XSLT

Exemplo com um vocabulário que não é o do trabalho (um livro), para mostrar a utilização das bibliotecas.

`xsd/livro.xsd`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           targetNamespace="urn:exemplo:livro" xmlns="urn:exemplo:livro"
           elementFormDefault="qualified">
  <xs:element name="livro">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="titulo" type="xs:string"/>
        <xs:element name="ano" type="xs:gYear"/>
        <xs:element name="autor" type="xs:string" maxOccurs="unbounded"/>
      </xs:sequence>
      <xs:attribute name="isbn" type="xs:string" use="required"/>
    </xs:complexType>
  </xs:element>
</xs:schema>
```

`xslt/livro.xsl` (XSLT 3.0: o resultado é um `map`, serializado em JSON)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="3.0"
    xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
    xmlns:xs="http://www.w3.org/2001/XMLSchema"
    xmlns:l="urn:exemplo:livro"
    exclude-result-prefixes="#all">

  <xsl:output method="json" indent="yes"/>

  <xsl:template match="/l:livro">
    <xsl:sequence select="map {
        'isbn':    string(@isbn),
        'titulo':  string(l:titulo),
        'ano':     xs:integer(l:ano),
        'autores': array { l:autor ! string(.) }
      }"/>
  </xsl:template>

</xsl:stylesheet>
```

Documento:

```xml
<livro xmlns="urn:exemplo:livro" isbn="978-972-0-00000-0">
  <titulo>Os Maias</titulo>
  <ano>1888</ano>
  <autor>Eça de Queirós</autor>
</livro>
```

Utilização em JavaScript:

```js
const fs = require("fs");
const { validateXML } = require("xmllint-wasm");
const SaxonJS = require("saxon-js");

// Validação XSD
const resultado = await validateXML({
  xml: [{ fileName: "livro.xml", contents: xml }],
  schema: [{ fileName: "livro.xsd", contents: fs.readFileSync("xsd/livro.xsd", "utf8") }]
});
resultado.valid;                          // true ou false
resultado.errors.map(e => e.message);     // ex.: "'antigo' is not a valid value of the atomic type 'xs:gYear'"
// Um XSD que inclui outros (xs:include / xs:import): passar os restantes em preload: [{ fileName, contents }]

// Transformação XSLT 3.0 -> JSON
const json = SaxonJS.XPath.evaluate(
  "transform(map{'stylesheet-text': $xsl, 'source-node': parse-xml($xml), 'delivery-format': 'serialized'})?output",
  [],
  { params: { xsl: fs.readFileSync("xslt/livro.xsl", "utf8"), xml } }
);
const livro = JSON.parse(json);
// { isbn: "978-972-0-00000-0", titulo: "Os Maias", ano: 1888, autores: ["Eça de Queirós"] }
```

## Modelo (mock-llm)

O serviço simula o modelo através de HTTP: `POST /v1/respostas` com `{ modeloId, tipoTarefa, prompt }`.
Interface, erros e exemplos de invocação (REST Client, Node, curl e PowerShell): `mock-llm/LEIAME.md`
e `mock-llm/exemplos/`. O endereço do serviço está em `LLM_URL` no `.env`.
