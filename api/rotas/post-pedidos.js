// POST /solicitacoes — receção de uma solicitação de assistência em XML.
// Contrato comum: coleção op_solicitacoes, _id = código da solicitação (ex.: R000001).
const express = require("express");
const { obterBd } = require("../lib/db");
const { validarXML, transformarXML } = require("../lib/xml");
const { chamarModelo } = require("../lib/llm");
// As pipelines (políticas, cache, ...) ficam em ficheiros JSON próprios na pasta pipelines/ e são importadas aqui:
const politicas = require("../pipelines/politicas-farol.json");

const NIVEIS = { publico: 1, interno: 2, confidencial: 3 };   // contrato comum: política de sensibilidade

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

  // 4. Políticas (pipelines/politicas-farol.json): corre sobre a equipa do pedido em op_equipas.
  //    Os dados do pedido entram no primeiro $set; o resto da pipeline está no ficheiro JSON.
  const bd = obterBd();
  const chaveSaldo = `${conteudo.equipa}-${recebidaEm.toISOString().slice(0, 7)}`;    // ex.: T01-2026-12
  const [avaliacao] = await bd.collection("op_equipas").aggregate([
    { $match: { _id: conteudo.equipa } },
    { $set: { pedido: {
      modelo: conteudo.limites.modelo,
      nivelSensibilidade: NIVEIS[conteudo.limites.sensibilidade],
      chaveSaldo
    } } },
    ...politicas
  ]).toArray();

  // Equipa que não existe em op_equipas: não tem modelos autorizados.
  const motivoPolitica = avaliacao ? avaliacao.motivo : "modelo_nao_autorizado";
  if (motivoPolitica) {
    await solicitacoes.insertOne({
      _id: conteudo.codigo, recebidaEm, xmlOriginal: xml, conteudo,
      estado: "rejeitado", motivoRejeicao: motivoPolitica, errosValidacao: [],
      consumo: null, resposta: null, chaveCache: null
    });
    return res.status(403).json({ solicitacao: conteudo.codigo, estado: "rejeitado", motivo: motivoPolitica });
  }

  // (a seguir: cache, com pipelines/cache-procurar.json)

  // 5. Chamada ao modelo
  const resultado = await chamarModelo({
    modeloId: conteudo.limites.modelo,
    tipoTarefa: conteudo.missao.tipo,
    prompt: montarPrompt(conteudo)
  });

  // Custo = tokens de entrada x preço de entrada + tokens de saída x preço de saída (preços por milhão)
  const custoEUR = resultado.ok
    ? (resultado.tokensInput * avaliacao.preco.entradaPorMilhaoEUR + resultado.tokensOutput * avaliacao.preco.saidaPorMilhaoEUR) / 1e6
    : 0;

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
      ? { tokensEntrada: resultado.tokensInput, tokensSaida: resultado.tokensOutput, custoEUR, latenciaMs: resultado.latenciaMs }
      : null,
    resposta: resultado.ok ? resultado.resposta : null,
    chaveCache: null
  };
  await solicitacoes.insertOne(documento);

  // Saldo do mês da equipa, usado pela política do orçamento no pedido seguinte
  // (a seguir passa para pipelines/registo-efeitos.json)
  if (resultado.ok) {
    await bd.collection("op_saldos").updateOne(
      { _id: chaveSaldo },
      {
        $inc: { pedidos: 1, tokensEntrada: resultado.tokensInput, tokensSaida: resultado.tokensOutput, custoEUR },
        $set: { equipa: conteudo.equipa, mes: chaveSaldo.slice(4), orcamentoEUR: avaliacao.orcamentoMensalEUR, atualizadoEm: new Date() }
      },
      { upsert: true }
    );
  }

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