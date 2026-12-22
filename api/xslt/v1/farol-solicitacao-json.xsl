<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="3.0"
    xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
    xmlns:xs="http://www.w3.org/2001/XMLSchema"
    xmlns:f="https://nortecsoft.pt/farol/v1"
    exclude-result-prefixes="#all">
    
    <xsl:output method="json" indent="yes"/>
    
    <xsl:template match="/f:solicitacao">
        <!-- detalhes da missão: o template certo é escolhido pelo nome do elemento -->
        <xsl:variable name="detalhes" as="map(*)">
            <xsl:apply-templates select="f:missao/*" mode="detalhes"/>
        </xsl:variable>
        <xsl:sequence select="map {
            'codigo':            string(@codigo),
            'versaoVocabulario': string(@versaoVocabulario),
            'submetidaEm':       string(@submetidaEm),
            'programador':       string(f:autoria/@programador),
            'equipa':            string(f:autoria/@equipa),
            'projeto':           string(f:autoria/@projeto),
            'missao': map {
            'tipo':     local-name(f:missao/*),
            'detalhes': $detalhes
            },
            'linguagem':         string(f:contexto/@linguagem),
            'ficheiros': array {
            f:contexto/f:ficheiro ! map {
            'caminho':  string(@caminho),
            'excertos': array {
            f:excerto ! map {
            'linhaInicio': xs:integer(@linhaInicio),
            'linhaFim':    xs:integer(@linhaFim),
            'codigo':      string(.)
            }
            }
            }
            },
            'limites': map {
            'modelo':            string(f:limites/@modelo),
            'maxTokensResposta': xs:integer(f:limites/@maxTokensResposta),
            'sensibilidade':     string(f:limites/@sensibilidade)
            },
            'templateVersao':    xs:integer(f:template/@versao),
            'resumo':            string(f:resumo)
            }"/>
    </xsl:template>
    
    <!-- correção de erro -->
    <xsl:template match="f:correcao" mode="detalhes">
        <xsl:sequence select="map {
            'mensagemErro':          string(f:mensagemErro),
            'comportamentoEsperado': string(f:comportamentoEsperado),
            'passosReproducao':      if (f:passosReproducao) then string(f:passosReproducao) else ()
            }"/>
    </xsl:template>
    
    <!-- geração de testes -->
    <xsl:template match="f:testes" mode="detalhes">
        <xsl:sequence select="map {
            'framework':    string(f:framework),
            'nivel':        string(f:nivel),
            'casosACobrir': array { f:casoACobrir ! string(.) }
            }"/>
    </xsl:template>
    
    <!-- refatorização -->
    <xsl:template match="f:refatorizacao" mode="detalhes">
        <xsl:sequence select="map {
            'objetivos':          array { f:objetivo ! string(.) },
            'preservarInterface': xs:boolean(f:preservarInterface)
        }"/>
    </xsl:template>

    <!-- explicação / documentação -->
    <xsl:template match="f:explicacao" mode="detalhes">
        <xsl:sequence select="map {
            'publicoAlvo': string(f:publicoAlvo),
            'formato':     string(f:formato)
        }"/>
    </xsl:template>

    <!-- revisão de segurança -->
    <xsl:template match="f:seguranca" mode="detalhes">
        <xsl:sequence select="map {
            'categorias': array { f:categoria ! string(.) },
            'referencia': if (f:referencia) then string(f:referencia) else ()
        }"/>
    </xsl:template>
    
</xsl:stylesheet>