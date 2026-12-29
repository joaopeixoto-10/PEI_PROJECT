// Executar com Node.js na raiz do projeto. Apenas leitura, sem ligação ao MongoDB.
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {Script} = require("node:vm");

// SHA-256 dos ficheiros de dados.zip em UTF-8. Aceitar finais de linha LF e CRLF.
const originais = {
    "dados/avaliacoes.csv": "7cc6c19a1355f67713f252d022889216a41bc6dcec7ce02a3f28bda18971d93c",
    "dados/equipas.csv": "466fc57f1ddfcafcf07d207f2a13fe2ca86d7727c84a9ec20fe70763bafe6485",
    "dados/metadados/avaliacoes.json": "d8c5c02b0c490101f62fc14222a51e8bd958032e1d1bb07603ce2ecd9c958e6f",
    "dados/metadados/equipas.json": "5db30bd5c47d6752a2a141f939dba44c702a24eb1d2c6a6c7d62ff0762b57279",
    "dados/metadados/modelos.json": "ad13eeeb66bfa915453290e07aa246d48000d96bd939cc1e0ac3b9cd3e68c685",
    "dados/metadados/pedidos.json": "e87ae01fb15188d98b6dc9c83ee30cdf3b88a33aedd096f15a27f1e0a312c360",
    "dados/metadados/projetos.json": "792f33891ee95eb30ffb1a1de58810d38c7ed24620b79b48062ebbe89eb299bd",
    "dados/metadados/templates.json": "2aaefba2836fe9230924a25ecadfaa0cd1377b9a32db66a0b7f2be27ff84002f",
    "dados/metadados/utilizadores.json": "fa4a799c14b3169d6e1152c86bba848a822f0e29a34577564d2b5ab7598c47fa",
    "dados/modelos.csv": "e59ad485ec19da8af33c102dd3541b2fe465903396402b0544c8da493d143574",
    "dados/pedidos.csv": "360497a440dc64a574348f96e278ee252c53d9a32d1d73fecfed7eb11dd12602",
    "dados/projetos.csv": "3acf8fdf7f90a5cd88a536cc9114a513092ebea248bc9ca3b14820cbab2c016a",
    "dados/templates.csv": "122e0128735fd4041bd28c309739d40c899d4f25dee38e19f30d5653b65ff417",
    "dados/utilizadores.csv": "0b3ef1c8fa883983e503a832a2b57e3d93470bc1cf702929f29e593a346dde4e",
};
const scripts = [
    "medallion/01-bronze.js", "medallion/01-operacionais.js", "medallion/02-quarentena.js",
    "medallion/02-prata.js", "medallion/03-ouro.js", "medallion/04-indices.js",
    "medallion/05-validacao.js", "medallion/lote-inicial.js", "medallion/run-all.js",
    "semantica/atividade.js", "semantica/proveniencia.js", "semantica/qualidade.js",
    "semantica/catalogo.js", "semantica/rastrear.js"
];

function ler(nome) {
    const texto = fs.readFileSync(path.join(__dirname, "..", nome), "utf8");
    if (!texto.trim()) throw new Error("Ficheiro vazio: " + nome);
    return texto.replace(/\r\n/g, "\n");
}

try {
    for (const [nome, esperado] of Object.entries(originais)) {
        const atual = createHash("sha256").update(ler(nome)).digest("hex");
        if (atual !== esperado) throw new Error("Conteudo diferente do original: " + nome);
    }
    ler("medallion/00-importacao.ps1");
    for (const nome of scripts) new Script(ler(nome), {filename:nome});
    console.log("OK | 7 CSV e 7 metadados iguais aos originais.");
    console.log("OK | Sintaxe de " + scripts.length + " scripts JS e presenca do importador.");
    console.log("Verificacao local concluida. Sem ligacao ao MongoDB.");
} catch (erro) {
    console.error("FALHA | " + erro.message);
    process.exitCode = 1;
}
