// Validação dos parâmetros (query string) dos endpoints analíticos.
// validarParametros("desde", "ate") devolve um middleware: se algum valor estiver mal, responde 400
// e a consulta não chega a correr; se estiver tudo bem, chama next() e o pedido segue para a rota.

function dataValida(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const d = new Date(texto + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().startsWith(texto);      // recusa datas como 2026-02-31
}

// Motivos que podem existir em motivoRejeicao: os dos CSV e os dois que só a API regista
// (erro_modelo e pedido_duplicado).
const MOTIVOS = ["xsd_invalido", "modelo_nao_autorizado", "dados_confidenciais", "orcamento_esgotado",
  "erro_modelo", "pedido_duplicado"];

const PARAMETROS = {
  desde:   { valido: dataValida, formato: "uma data AAAA-MM-DD" },
  ate:     { valido: dataValida, formato: "uma data AAAA-MM-DD" },
  mes:     { valido: (v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v), formato: "um mês AAAA-MM" },
  semana:  { valido: (v) => /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(v), formato: "uma semana ISO AAAA-Wnn" },
  equipa:  { valido: (v) => /^T\d{2}$/.test(v), formato: "um código de equipa (T01)" },
  motivo:  { valido: (v) => MOTIVOS.includes(v), formato: "um destes: " + MOTIVOS.join(", ") },
  acima80: { valido: (v) => v === "true" || v === "false", formato: "true ou false" },
  ordenar: { valido: (v) => v === "tokens" || v === "custo", formato: "tokens ou custo" }
};

function validarParametros(...aceites) {
  return (req, res, next) => {
    const recusar = (mensagem) => res.status(400).json({ erro: "parametros_invalidos", mensagem });

    for (const [nome, valor] of Object.entries(req.query)) {
      // um nome errado é recusado, para não devolver todos os dados como se o filtro tivesse sido aplicado
      if (!aceites.includes(nome)) return recusar(`Parâmetro desconhecido: ${nome}`);
      // typeof: um parâmetro repetido chega como lista
      if (typeof valor !== "string" || !PARAMETROS[nome].valido(valor)) {
        return recusar(`${nome} tem de ser ${PARAMETROS[nome].formato}`);
      }
    }
    const { desde, ate } = req.query;
    if (desde && ate && desde >= ate) return recusar("desde tem de ser anterior a ate");
    next();
  };
}

// Filtro por período sobre _id.dia, que é texto AAAA-MM-DD (a ordem alfabética é a cronológica).
// desde é inclusivo e ate é exclusivo. Sem parâmetros devolve {}, ou seja, todos os dias.
function filtroPeriodo({ desde, ate }) {
  const dia = {};
  if (desde) dia.$gte = desde;
  if (ate) dia.$lt = ate;
  return Object.keys(dia).length ? { "_id.dia": dia } : {};
}

module.exports = { validarParametros, filtroPeriodo };
