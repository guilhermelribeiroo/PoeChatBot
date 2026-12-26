# 0003. Contrato SSE do streaming de chat

Status: aceito

## Contexto
O endpoint `POST /api/chat/stream` responde `text/event-stream`. Depois que o servidor começa a escrever o corpo, o status HTTP (200) e os headers já foram enviados ao cliente: uma falha a partir daí não pode mais virar um 400/500 nem um `ProblemDetails`. Só falhas anteriores ao primeiro byte (validação do corpo, exceção antes de iniciar a resposta) são respostas HTTP comuns (`application/problem+json`). O parser SSE do frontend (`web/src/api/sse.ts`) entrega os eventos ao callback do cliente; sem tratar um evento de erro, uma falha no meio do stream pareceria uma resposta concluída normalmente.

## Decisão
O stream carrega apenas eventos nomeados no campo `event`, com `data` como texto puro (não JSON):

| event | data | quando |
|---|---|---|
| `delta` | texto cru do modelo (um pedaço por atualização não vazia, na ordem) | zero ou mais vezes |
| `done` | vazio | exatamente uma vez, sempre por último, somente em sucesso |
| `error` | sempre a constante genérica `An error occurred while generating the response.` | exatamente uma vez, sempre por último, somente em falha |

- Regra do evento terminal: todo stream encerrado pelo servidor termina com exatamente um evento terminal, `done` (inclusive quando o modelo responde vazio) ou `error`, nunca ambos, e nada é emitido depois dele. Cancelamento do cliente não emite evento terminal.
- O payload de `delta` é texto cru, não JSON, para não codificar/decodificar cada pedaço no fio.
- O evento `error` não carrega tipo, mensagem, stack, modelo ou provedor: é uma mensagem genérica de uma linha. A exceção original é logada só no servidor (`ILogger.LogError`), sem o conteúdo da mensagem do usuário; o cliente nunca recebe detalhes internos.
- Falhas antes do início do stream continuam sendo respostas HTTP: 400 (`application/problem+json`, inclusive o limite de 4000 caracteres da mensagem, contado com `string.Length`) e 500 (`application/problem+json`, sem detalhes internos). Elas não são eventos SSE.
- Contrato do consumidor: o frontend deve lançar `StreamError` ao receber `error`, mantendo os `delta` já entregues; `done` é tolerado, mas não exigido. Queda de socket depois do início da resposta continua sendo erro de conexão (`NetworkError`/`AbortError`), não um evento `error`.

## Consequências
- Falhas no meio da geração ficam visíveis ao usuário de forma controlada, sem vazar detalhes internos.
- O frontend precisa tratar `error`; ignorar eventos desconhecidos não é mais suficiente.
- `done` é opcional para clientes que só consomem o corpo até o fim; clientes novos podem confiar que `done`/`error` é o último evento.
- Falhas de rede/socket depois do início da resposta não chegam como evento `error`; apenas o encerramento anormal do corpo sinaliza isso.
- Mudanças futuras no contrato (novos eventos) exigem atualizar este ADR e o frontend.
