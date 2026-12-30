// POST /solicitacoes — receção de uma solicitação de assistência em XML.
// Contrato comum: coleção op_solicitacoes, _id = código da solicitação (ex.: R000001).
const express = require("express");
const { obterBd } = require("../lib/db");
const { obterVersao, validarXML, transformarXML } = require("../lib/xml");
const { chamarModelo } = require("../lib/llm");
const { calcularChave } = require("../lib/cache");
// As pipelines (políticas, cache, ...) ficam em ficheiros JSON próprios na pasta pipelines/ e são importadas aqui:
const politicas = require("../pipelines/politicas-farol.json");
const cacheProcurar = require("../pipelines/cache-procurar.json");
const registoEfeitos = require("../pipelines/registo-efeitos.json");

const NIVEIS = { publico: 1, interno: 2, confidencial: 3 };   // contrato comum: política de sensibilidade

const router = express.Router();

// Texto enviado ao modelo: o resumo, os detalhes da missão e os excertos de código da solicitação.
function montarPrompt(conteudo) {
  const partes = [conteudo.resumo, JSON.stringify(conteudo.missao.detalhes)];
  for (const ficheiro of conteudo.ficheiros) {
    for (const excerto of ficheiro.excertos) {
      partes.push(`// ${ficheiro.caminho} (linhas ${excerto.linhaInicio}-${excerto.linhaFim})\n${excerto.codigo}`);
    }
  }
  return partes.join("\n\n");
}

// O XSD 1.0 não compara dois valores entre si, por isso esta regra do contrato é verificada aqui:
// em cada excerto, linhaFim não pode ser menor que linhaInicio. Devolve a lista de erros (vazia se estiver tudo bem).
function verificarLinhas(conteudo) {
  const erros = [];
  for (const ficheiro of conteudo.ficheiros) {
    for (const excerto of ficheiro.excertos) {
      if (excerto.linhaFim < excerto.linhaInicio) {
        erros.push(`${ficheiro.caminho}: linhaFim (${excerto.linhaFim}) é menor que linhaInicio (${excerto.linhaInicio})`);
      }
    }
  }
  return erros;
}

// Efeitos de um pedido já guardado (pipelines/registo-efeitos.json): recalcula, a partir de op_solicitacoes,
// o saldo do mês da equipa (op_saldos) e a entrada da cache (op_cache).
async function registarEfeitos(solicitacoes, equipa, recebidaEm, chaveCache) {
  const inicioDoMes = new Date(Date.UTC(recebidaEm.getUTCFullYear(), recebidaEm.getUTCMonth(), 1));
  const inicioDoSeguinte = new Date(Date.UTC(recebidaEm.getUTCFullYear(), recebidaEm.getUTCMonth() + 1, 1));
  await solicitacoes.aggregate([
    { $match: { "conteudo.equipa": equipa, recebidaEm: { $gte: inicioDoMes, $lt: inicioDoSeguinte } } },
    ...registoEfeitos.saldos
  ]).toArray();
  await solicitacoes.aggregate([{ $match: { chaveCache } }, ...registoEfeitos.cache]).toArray();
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
  const versao = obterVersao(xml);      // pelo namespace do elemento raiz: v1
  const validacao = await validarXML(xml, `${versao}/farol-solicitacao.xsd`);
  if (!validacao.valido) {
    await solicitacoes.insertOne({
      recebidaEm, xmlOriginal: xml, conteudo: null,
      estado: "rejeitado", motivoRejeicao: "xsd_invalido", errosValidacao: validacao.erros
    });
    return res.status(400).json({ estado: "rejeitado", motivo: "xsd_invalido", errosValidacao: validacao.erros });
  }

  // 2. Conversão para JSON com o XSLT
  const conteudo = transformarXML(xml, `${versao}/farol-solicitacao-json.xsl`);

  //    e verificação das linhas dos excertos, tratada como um documento inválido (xsd_invalido)
  const errosLinhas = verificarLinhas(conteudo);
  if (errosLinhas.length > 0) {
    await solicitacoes.insertOne({
      recebidaEm, xmlOriginal: xml, conteudo: null,
      estado: "rejeitado", motivoRejeicao: "xsd_invalido", errosValidacao: errosLinhas
    });
    return res.status(400).json({ estado: "rejeitado", motivo: "xsd_invalido", errosValidacao: errosLinhas });
  }

    // 3. O mesmo código não pode ser usado duas vezes. A tentativa fica guardada como rejeitada,
  //    sem _id próprio, porque o código já pertence a outra solicitação.
  if (await solicitacoes.findOne({ _id: conteudo.codigo })) {
    await solicitacoes.insertOne({
      recebidaEm, xmlOriginal: xml, conteudo,
      estado: "rejeitado", motivoRejeicao: "pedido_duplicado", errosValidacao: [],
      consumo: null, resposta: null, chaveCache: null
    });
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

  // Cache (pipelines/cache-procurar.json): se já houve um pedido igual, devolve a resposta guardada
  // sem chamar o modelo. Os tokens e o custo ficam a 0, como nos CSV.
  const chaveCache = calcularChave(conteudo);
  const [guardada] = await bd.collection("op_cache").aggregate([{ $match: { _id: chaveCache } }, ...cacheProcurar]).toArray();
  if (guardada) {
    const consumo = { tokensEntrada: 0, tokensSaida: 0, custoEUR: 0, latenciaMs: Date.now() - recebidaEm.getTime() };
    await solicitacoes.insertOne({
      _id: conteudo.codigo, recebidaEm, xmlOriginal: xml, conteudo,
      estado: "cache", motivoRejeicao: null, errosValidacao: [],
      consumo, resposta: guardada.resposta, chaveCache
    });
    await registarEfeitos(solicitacoes, conteudo.equipa, recebidaEm, chaveCache);
    return res.status(200).json({
      solicitacao: conteudo.codigo,
      estado: "cache",
      resposta: guardada.resposta,
      consumo,
      poupanca: { tokens: guardada.tokensPoupados, custoEUR: guardada.custoPoupadoEUR, solicitacaoOrigem: guardada.solicitacaoOrigem }
    });
  }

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
    chaveCache
  };
  await solicitacoes.insertOne(documento);

  if (resultado.ok) await registarEfeitos(solicitacoes, conteudo.equipa, recebidaEm, chaveCache);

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