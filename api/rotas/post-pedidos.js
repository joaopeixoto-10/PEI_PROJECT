// POST /solicitacoes — receção de uma solicitação de assistência em XML.
// Contrato comum: coleção op_solicitacoes, _id = código da solicitação (ex.: R000001).
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarXML, transformarXML } = require("../lib/xml");
const { chamarModelo } = require("../lib/llm");
// As pipelines (políticas, cache, ...) ficam em ficheiros JSON próprios na pasta pipelines/ e são importadas aqui:
// const exemplo = require("../pipelines/<ficheiro>.json");

const router = express.Router();

// Texto enviado ao modelo: o resumo e os excertos de código da solicitação.
function montarPrompt(conteudo) {
  const partes = [conteudo.resumo];
  for (const ficheiro of conteudo.ficheiros) {
    for (const excerto of ficheiro.excertos) {
      partes.push(`// ${ficheiro.caminho} (linhas ${excerto.linhaInicio}-${excerto.linhaFim})\n${excerto.codigo}`);
    }
  }
  return partes.join("\n\n");
}

router.post("/solicitacoes", async (req, res) => {
  const xml = req.body;      // texto do documento (Content-Type: application/xml)
  if (typeof xml !== "string" || xml.trim() === "") {
    return res.status(400).json({ erro: "corpo_vazio", mensagem: "Enviar a solicitação em XML (Content-Type: application/xml)" });
  }

  const solicitacoes = obterBd().collection("op_solicitacoes");
  const recebidaEm = new Date();

  // 1. Validação com o XSD. Se falhar, fica registada como rejeitada (xsd_invalido).
  //    Sem _id próprio (o MongoDB cria um), porque num XML inválido o código pode faltar ou estar errado,
  //    e assim o programador pode voltar a enviar a solicitação corrigida com o mesmo código.
  const validacao = await validarXML(xml, "v1/farol-solicitacao.xsd");
  if (!validacao.valido) {
    await solicitacoes.insertOne({
      recebidaEm, xmlOriginal: xml, conteudo: null,
      estado: "rejeitado", motivoRejeicao: "xsd_invalido", errosValidacao: validacao.erros
    });
    return res.status(400).json({ estado: "rejeitado", motivo: "xsd_invalido", errosValidacao: validacao.erros });
  }

  // 2. Conversão para JSON com o XSLT
  const conteudo = transformarXML(xml, "v1/farol-solicitacao-json.xsl");

  // 3. O mesmo código não pode ser usado duas vezes
  if (await solicitacoes.findOne({ _id: conteudo.codigo })) {
    return res.status(409).json({ estado: "rejeitado", motivo: "pedido_duplicado", solicitacao: conteudo.codigo });
  }

  // 4. Políticas e cache: a fazer (pipelines/politicas-farol.json e cache-procurar.json)

  // 5. Chamada ao modelo
  const resultado = await chamarModelo({
    modeloId: conteudo.limites.modelo,
    tipoTarefa: conteudo.missao.tipo,
    prompt: montarPrompt(conteudo)
  });

  // 6. Registo em op_solicitacoes
  const documento = {
    _id: conteudo.codigo,
    recebidaEm,
    xmlOriginal: xml,
    conteudo,
    estado: resultado.ok ? "respondido" : "rejeitado",
    motivoRejeicao: resultado.ok ? null : "erro_modelo",
    errosValidacao: [],
    consumo: resultado.ok
      ? { tokensEntrada: resultado.tokensInput, tokensSaida: resultado.tokensOutput, custoEUR: null, latenciaMs: resultado.latenciaMs }
      : null,
    resposta: resultado.ok ? resultado.resposta : null,
    chaveCache: null
  };
  await solicitacoes.insertOne(documento);

  // 7. Resposta em JSON
  if (!resultado.ok) {
    return res.status(502).json({ solicitacao: conteudo.codigo, estado: "rejeitado", motivo: "erro_modelo", mensagem: resultado.mensagem });
  }
  res.status(201).json({
    solicitacao: conteudo.codigo,
    estado: documento.estado,
    resposta: documento.resposta,
    consumo: documento.consumo
  });
});

module.exports = router;