# PEI - Farol | Carga inicial dos sete CSV para a area de entrada.
# A partir da raiz do repositorio:
#   .\medallion\00-importacao.ps1
#   .\medallion\00-importacao.ps1 -Importar -Utilizador dinis_pei -Uri 'mongodb+srv://HOST/pei'
# Sem -Importar, apenas valida os ficheiros locais. Nunca incluir a senha na URI.
[CmdletBinding()]
param(
    [switch]$Importar,
    [string]$Utilizador,
    [string]$Uri
)

$ErrorActionPreference = 'Stop'
$pasta = Join-Path (Split-Path -Parent $PSScriptRoot) 'dados'
$fontes = @('equipas', 'modelos', 'utilizadores', 'projetos', 'templates', 'pedidos', 'avaliacoes')
$colecao = 'landing_csv'

if ($Importar) {
    if (-not $Utilizador -or $Uri -notmatch '^mongodb(\+srv)?://[a-zA-Z0-9.:-]+/[a-zA-Z0-9_-]+$') {
        throw 'Indica -Utilizador e -Uri com o servidor e a base, sem credenciais.'
    }
    Get-Command mongoimport -CommandType Application -ErrorAction Stop | Out-Null
}

# Uma linha JSON por documento. O ficheiro temporario nunca inclui credenciais.
$temporario = [System.IO.Path]::GetTempFileName()
$total = 0
$idCarga = 'exec-importacao-' + [guid]::NewGuid().ToString('N')
$contagens = [ordered]@{}
try {
    $utf8 = [System.Text.UTF8Encoding]::new($false)
    $saida = [System.IO.StreamWriter]::new($temporario, $false, $utf8)
    try {
        foreach ($nome in $fontes) {
            $ficheiro = "$nome.csv"
            $csv = Join-Path $pasta $ficheiro
            $json = Join-Path $pasta "metadados/$nome.json"
            $meta = Get-Content -LiteralPath $json -Raw -Encoding UTF8 | ConvertFrom-Json
            $colunas = @($meta.colunas.nome)
            $cabecalho = Get-Content -LiteralPath $csv -Encoding UTF8 -TotalCount 1
            if ($meta.ficheiro -cne $ficheiro -or $meta.separador -ne ',' -or
                $meta.codificacao -ne 'UTF-8' -or $cabecalho -cne ($colunas -join ',')) {
                throw "Metadados ou cabecalho inesperados em $ficheiro."
            }

            # A linha 1 e o cabecalho. Nos CSV originais cada registo ocupa uma linha.
            $linha = 1
            Import-Csv -LiteralPath $csv -Delimiter ',' -Encoding UTF8 | ForEach-Object {
                $linha++
                # Manter os valores em texto, sem normalizacao ou deduplicacao.
                $documento = [ordered]@{
                    _id      = "${ficheiro}:$linha"
                    ficheiro = $ficheiro
                    linha    = $linha
                    dados    = $_
                    execucaoCarga = $idCarga
                }
                $saida.WriteLine((ConvertTo-Json -InputObject $documento -Depth 4 -Compress))
            }
            $quantidade = $linha - 1
            if ($quantidade -eq 0) { throw "Sem registos em $ficheiro." }
            $contagens[$nome] = $quantidade
            $total += $quantidade
            Write-Host ("{0,-22} {1,6}" -f $ficheiro, $quantidade)
        }
    } finally {
        $saida.Dispose()
    }

    Write-Host "Total preparado: $total"
    if (-not $Importar) {
        Write-Host 'Validacao local concluida. Nenhum dado enviado ao MongoDB.'
        return
    }

    # Executar uma vez. Uma repeticao com os mesmos originais substitui os mesmos
    # documentos por _id, sem apagar a colecao nem eliminar os duplicados do CSV.
    Write-Host "Destino: $Uri | Colecao: $colecao"
    $argumentos = @(
        '--uri', $Uri, '--username', $Utilizador, '--authenticationDatabase', 'admin',
        '--collection', $colecao, '--type', 'json', '--file', $temporario,
        '--mode', 'upsert', '--stopOnError'
    )
    if ($total -ne 38735) { throw 'Lote diferente dos CSV fornecidos.' }
    $inicio = [DateTime]::UtcNow
    & mongoimport @argumentos
    if ($LASTEXITCODE -ne 0) {
        throw 'Falha na carga. Pode haver dados parciais. Verifica o erro antes de repetir.'
    }
    # So registar uma carga real, depois do sucesso de mongoimport.
    # Extended JSON mantem as datas como BSON Date. O segundo pedido de senha e esperado.
    $fim = [DateTime]::UtcNow
    $atividade = [ordered]@{
        _id = $idCarga
        tipo = 'prov:Activity'
        agente = 'Farol/mongoimport'
        script = 'medallion/00-importacao.ps1'
        usou = @($fontes | ForEach-Object { $_ + '.csv' })
        entradas = $contagens
        iniciadaEm = @{ '$date' = $inicio.ToString('yyyy-MM-ddTHH:mm:ss.fffZ') }
        terminadaEm = @{ '$date' = $fim.ToString('yyyy-MM-ddTHH:mm:ss.fffZ') }
        estado = 'concluida'
        destinosPrevistos = @($colecao)
        gerou = @($colecao)
        saidas = @{ landing_csv = $total }
        registosLidos = $total
        registosEscritos = $total
    }
    $jsonAtividade = ConvertTo-Json -InputObject $atividade -Depth 6 -Compress
    [System.IO.File]::WriteAllText($temporario, $jsonAtividade, $utf8)
    Write-Host 'Dados importados. Autentica novamente para registar a atividade.'
    $registo = @(
        '--uri', $Uri, '--username', $Utilizador, '--authenticationDatabase', 'admin',
        '--collection', 'sem_proveniencia', '--type', 'json', '--file', $temporario,
        '--mode', 'insert', '--stopOnError'
    )
    & mongoimport @registo
    if ($LASTEXITCODE -ne 0) { throw 'Dados importados mas atividade por confirmar. Nao avancar.' }
    Write-Host "Carga terminada. Atividade: $idCarga"
} finally {
    Remove-Item -LiteralPath $temporario -ErrorAction SilentlyContinue
}
