# mock-llm — serviço que simula o modelo de linguagem

Simula um fornecedor de LLM (NeuroCloud) através de HTTP. **Não alterar.**
Não chama nenhum serviço externo: a resposta, os tokens e a latência são calculados a partir do pedido,
e o mesmo pedido dá sempre o mesmo resultado. A resposta demora entre ~0,2 e 3 segundos (simula a espera do modelo).

## Executar

```
npm install
npm start          # http://localhost:4000  (outra porta: PORT=4100 npm start)
```

## Interface

| Método | Caminho | Corpo | Resposta |
|---|---|---|---|
| GET | `/v1/modelos` | — | `[{ id, nome, contextoMaxTokens }]` |
| POST | `/v1/respostas` | `{ modeloId, tipoTarefa, prompt }` | `{ modeloId, resposta, tokensInput, tokensOutput, latenciaMs, terminadoEm }` |

- `modeloId`: M1 a M5 (como em `modelos.csv`)
- `tipoTarefa`: `correcao`, `refatorizacao`, `testes`, `explicacao`, `seguranca`

Erros (`{ erro, mensagem }`): 400 (prompt em falta ou tipo de tarefa desconhecido), 404 (modelo desconhecido),
413 (pedido excede o contexto do modelo).

## Exemplos de invocação

- `exemplos/mock.http` — pedidos para a extensão REST Client do VS Code (todos os casos, incluindo erros);
- `exemplos/exemplo.js` — invocação a partir de Node: `node exemplos/exemplo.js`.

Na linha de comando:

```
# Linux / macOS
curl -X POST http://localhost:4000/v1/respostas -H "Content-Type: application/json" \
     -d '{"modeloId":"M2","tipoTarefa":"correcao","prompt":"Corrigir NullPointerException no serviço de faturação."}'
```

```
# Windows (PowerShell)
Invoke-RestMethod -Method Post -Uri http://localhost:4000/v1/respostas -ContentType "application/json" `
  -Body '{"modeloId":"M2","tipoTarefa":"correcao","prompt":"Corrigir NullPointerException no serviço de faturação."}'
```

No trabalho, o mock é chamado pela API do grupo (`api/lib/llm.js`), com o endereço definido em `LLM_URL` no `.env`.
