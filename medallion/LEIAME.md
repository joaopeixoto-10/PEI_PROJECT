# Farol | Execução do processamento Medallion

Executar no PowerShell a partir da raiz de PEI_PROJECT. A base chama-se `pei`.
O nome é igual em todos os ambientes. O servidor distingue a instalação de teste do Atlas do grupo.

| Objetivo | Secções |
|---|---|
| Verificar o projeto localmente, sem credenciais | 1 |
| Consultar a instalação já existente | 2 e 3 |
| Reproduzir a carga numa instância de teste vazia | 1, 2, 4 e 5 |
| Atualizar os indicadores depois de a API receber pedidos | 2 e 5 |

## 1. Preparar o código e os dados

Para uma reprodução exata, guardar o resultado de `git rev-parse HEAD` com as evidências do teste.
Numa cópia nova, clonar o repositório, entrar na pasta e selecionar essa revisão.
Se a entrega for um ZIP, extrair o código da mesma revisão e abrir a pasta do projeto.

~~~powershell
git clone https://github.com/joaopeixoto-10/PEI_PROJECT.git
Set-Location PEI_PROJECT
$revisao = Read-Host "Commit da entrega com o verificador incluido"
git switch --detach $revisao
~~~

Usar Node.js, mongosh e as MongoDB Database Tools (incluem mongoimport).
Versões usadas no desenvolvimento em Windows: Node.js 26.13.1, mongosh 2.14.1 e mongoimport 100.20.1.
O processamento de dados dispensa o arranque da API e do mock. O verificador usa apenas módulos do Node.js.

Extrair `dados.zip` dos recursos da unidade curricular na raiz do projeto.
A pasta `dados/` não está no Git. Disponibilizar o arquivo original com os materiais de reprodução.
Se a pasta já existir, começar pela verificação. Evitar criar `dados/dados/`.

~~~powershell
node --version
mongosh --version
mongoimport --version
node .\medallion\verificar-reproducao.cjs
if ($LASTEXITCODE -ne 0) { throw "Verificar o codigo e dados.zip." }
.\medallion\00-importacao.ps1
~~~

O verificador compara os sete CSV e os sete JSON de `dados/metadados/` com as impressões SHA-256
dos originais, uniformizando CRLF e LF. Verifica a sintaxe dos 14 scripts JavaScript e a presença do importador.
O PowerShell valida os cabeçalhos e prepara 38 735 registos num ficheiro temporário que remove no fim.
Sem `-Importar`, nenhum dado é enviado.

## 2. Preparar a sessão

Abrir um terminal novo em cada mudança de ambiente. Usar uma conta de base de dados autorizada,
com acesso de rede ao cluster e permissões adequadas às operações. Para gravar, é necessário poder
escrever em pei e criar coleções e índices. Usar o URI sem credenciais, parâmetros ou barra final
adicional, por exemplo `mongodb+srv://nome-cluster.exemplo.mongodb.net/pei`. Introduzir a senha apenas
quando pedida. Não guardar credenciais no Git nem nos registos de execução.

~~~powershell
$uri = Read-Host "URI do servidor escolhido terminado em /pei"
if ($uri -notmatch '^mongodb(\+srv)?://[a-zA-Z0-9.:-]+/pei$') { throw "URI invalido" }
$utilizador = Read-Host "Utilizador da base de dados"
$authFarol = @($uri, '--username', $utilizador, '--authenticationDatabase', 'admin')
function Invoke-FarolScript([string]$ficheiro) {
    mongosh @authFarol --file $ficheiro
    if ($LASTEXITCODE -ne 0) { throw "Falha em $ficheiro. Interromper e verificar a causa." }
}
mongosh @authFarol --eval 'print(db.getName()); printjson(db.getCollectionNames())'
~~~

Confirmar o servidor na ligação e o nome `pei`. Se a ligação falhar, parar.
Se a API também for usada, confirmar o mesmo servidor em `api/.env` e definir `DB_NAME=pei`.
O valor predefinido do projeto base é `nortecsoft`. Reiniciar a API após alterar a configuração.

## 3. Instalação existente | Apenas leitura

Não repetir a importação nem a instalação inicial no Atlas partilhado.
Ao atualizar uma instalação anterior à introdução de `_prov`, executar primeiro a secção 5
para materializar as referências, antes de validar ou rastrear. Não se recriam atividades antigas.
O diagnóstico calcula uma previsão da Prata. A Ouro usa a Prata já gravada.
A validação e o rastreio consultam o último estado persistido.

~~~powershell
$env:PEI_PREVER = "1"
try {
    Invoke-FarolScript "medallion/run-all.js"
    Invoke-FarolScript "medallion/05-validacao.js"
    Invoke-FarolScript "semantica/rastrear.js"
} finally {
    Remove-Item Env:PEI_PREVER -ErrorAction SilentlyContinue
}
~~~

Por omissão, R000684 remete para as linhas 685 de pedidos.csv e 3703 de avaliacoes.csv.
O grupo da Q1 corresponde à equipa T03 em janeiro de 2026.
Se a API recebeu pedidos após o último lote, os totais podem divergir até à próxima atualização.

## 4. Primeira instalação | Apenas numa instância isolada vazia

Reservar um servidor de teste distinto do Atlas do grupo e repetir a secção 2 nesse servidor.
Executar sem pedidos concorrentes. A verificação de base vazia tem de ocorrer antes do importador,
pois o modo upsert pode substituir documentos com a mesma chave. Não prosseguir se algum passo falhar.

~~~powershell
& {
    $ErrorActionPreference = 'Stop'
    if ($env:PEI_PREVER -eq '1') { throw "Usar uma sessao nova para instalar." }
    node .\medallion\verificar-reproducao.cjs
    if ($LASTEXITCODE -ne 0) { throw "Falha na verificacao local." }
    mongosh @authFarol --eval 'if (db.getCollectionNames().length !== 0) quit(2)'
    if ($LASTEXITCODE -ne 0) { throw "Base ocupada ou inacessivel. Carga interrompida." }
    .\medallion\00-importacao.ps1 -Importar -Utilizador $utilizador -Uri $uri
    if ($LASTEXITCODE -ne 0) { throw "Falha na importacao." }
    try {
        $env:PEI_CARGA_INICIAL = '1'
        Invoke-FarolScript "medallion/lote-inicial.js"
    } finally {
        Remove-Item Env:PEI_CARGA_INICIAL -ErrorAction SilentlyContinue
    }
}
~~~

A importação pede a palavra-passe duas vezes, para os dados e para a atividade de importação.
O lote inicial exige que as 38 735 linhas apontem para essa atividade. Regista depois as três
transformações e prepara as coleções da API. Em caso de carga parcial, inspecionar a falha
e usar uma nova instância isolada para outro ensaio. Nunca apagar coleções partilhadas.

Para a primeira execução da secção 5, definir antes `$env:PEI_CRIAR_INDICES = '1'`.
Isto permite ao lote criar os índices após materializar os primeiros resultados.
Os scripts individuais da Prata e da Ouro apenas fazem previsão quando chamados diretamente.

## 5. Executar e validar o lote periódico

Executar um lote de cada vez com as origens estáveis, por exemplo no final do dia.
A API mantém as políticas, os saldos e a cache nas coleções operacionais durante cada pedido.
O lote recalcula a Prata e a Ouro por completo, atualiza os resultados por chave com `$merge`,
regista a proveniência, calcula a qualidade, atualiza o catálogo e executa a validação.
As etapas não formam uma transação única. O processo pressupõe que as origens não são apagadas.
Uma chave eliminada na origem pode continuar materializada no destino.

~~~powershell
if ($env:PEI_PREVER -eq '1') { throw "Desativar o modo de previsao antes de gravar." }
try {
    $env:PEI_EXECUTAR_LOTE = '1'
    Invoke-FarolScript "medallion/run-all.js"
} finally {
    Remove-Item Env:PEI_EXECUTAR_LOTE, Env:PEI_CRIAR_INDICES -ErrorAction SilentlyContinue
}
Invoke-FarolScript "semantica/rastrear.js"
~~~

Confirmar `Lote concluido e validado` e `Ligacao Prata-Ouro confirmada`.
Sem pedidos da API, o aviso de integração pendente é esperado. Na instalação isolada, repetir
apenas a secção 5 sem alterar as fontes e comparar os resultados.

| Indicador com os CSV originais e a API vazia | Primeiro lote | Segundo lote |
|---|---:|---:|
| Landing e total nas sete coleções Bronze, em cada camada | 38 735 | 38 735 |
| Quarentena (107 pedidos e 129 avaliações) | 236 | 236 |
| Pedidos na Prata | 24 128 | 24 128 |
| Veredictos incorporados | 14 288 | 14 288 |
| Grupos nas oito coleções Ouro | 20 235 | 20 235 |
| Coleções no catálogo | 30 | 30 |
| Atividades acumuladas desde a instalação nova | 6 | 8 |
| Medições de qualidade acumuladas | 53 | 106 |

Os totais históricos de atividades e medições dependem do número de execuções.
A idempotência é verificada nos resultados analíticos. Cada execução tem identidade própria.
Guardar a revisão, versões das ferramentas, contagens e identificadores das duas execuções,
sem credenciais. Para testar com a API, usar o cenário R024301 numa instância isolada, verificando
primeiro que o código está livre. Não usar os testes de limpeza na base partilhada.

Ver também [modelação e índices](../docs/modelacao-indices.md),
[qualidade dos CSV](../docs/qualidade-csv.md) e [proveniência](../semantica/LEIAME.md).
