<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
    xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:f="https://nortecsoft.pt/farol/v1"
    exclude-result-prefixes="#all">

    <!-- O resultado é JSON, não XML -->
    <xsl:output method="json" indent="yes"/>

    <!-- Quando encontrar a raiz f:veredicto, produz este objeto JSON -->
    <xsl:template match="/f:veredicto">
        <xsl:sequence select="
                map {
                    'solicitacao': string(@solicitacao),
                    'versaoVocabulario': string(@versaoVocabulario),
                    'avaliadoEm': string(@avaliadoEm),
                    'desfecho': string(f:desfecho),
                    'testes': if (f:balancoTestes)
                    then
                        map {
                            'gerados': xs:integer(f:balancoTestes/@gerados),
                            'passaram': xs:integer(f:balancoTestes/@passaram)
                        }
                    else
                        (),
                    'nota': if (f:nota) then
                        string(f:nota)
                    else
                        ()
                }"/>
    </xsl:template>
</xsl:stylesheet>
