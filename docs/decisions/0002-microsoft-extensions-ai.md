# 0002. Microsoft.Extensions.AI 10.3.0 como abstração de LLM

Status: aceito

## Contexto
O módulo Chat precisa falar com o LLM (OpenAI) por streaming, com telemetria e logging, sem que tipos do SDK da OpenAI vazem para os módulos. A versão 10.3.0 de `Microsoft.Extensions.AI`/`Microsoft.Extensions.AI.OpenAI` foi validada contra os pacotes instalados (assinaturas de `IChatClient`, `AddChatClient`, middlewares do `ChatClientBuilder` e o adapter `AsIChatClient()`); existem versões mais recentes da linha 10.x e 11.x, mas o projeto foi pinado em 10.3.0, estável, alinhada ao .NET 10.

## Decisão
- Pinar `Microsoft.Extensions.AI` e `Microsoft.Extensions.AI.OpenAI` em `10.3.0` (e `Microsoft.Extensions.Configuration.Abstractions` em `10.0.3`, usado pelo setup de IA) via Central Package Management. Nenhum pré-release.
- Expor `IChatClient` como única abstração de chat para os módulos. O SDK `OpenAI` (transitivo de `Microsoft.Extensions.AI.OpenAI`) fica confinado a `PoeChatBot.BuildingBlocks`. O cliente é construído com `new OpenAI.Chat.ChatClient(model, apiKey).AsIChatClient()` no endpoint padrão ou com `ApiKeyCredential` + `OpenAIClientOptions { Endpoint = ... }` quando `Ai:Endpoint` é configurado (endpoint OpenAI-compatible). Um teste de arquitetura garante que nenhum módulo depende do namespace `OpenAI`.
- Registrar `IChatClient` uma única vez em `AddAiChatClient` com o pipeline do `ChatClientBuilder`: function invocation, logging e OpenTelemetry (source `PoeChatBot.AI`), com `EnableSensitiveData = false`. Toda chamada LLM passa por esse pipeline, então é rastreada. Na 10.3.0 o primeiro `Use` é a camada mais externa.
- O nome do modelo vem de `Ai:ChatModel` e o endpoint opcional de `Ai:Endpoint` (ambos em configuração; `appsettings.Development.json` aponta para Ollama local). A chave vem de `Ai:ApiKey` ou `OPENAI_API_KEY` (variável de ambiente ou user-secrets); sem `Ai:Endpoint` ela é obrigatória, e com endpoint configurado é usado um placeholder quando ausente. A factory é lazy, então nada lê a chave no startup. Erros de configuração só aparecem na primeira chamada.

## Consequências
- Trocar de provedor/modelo ou de versão da biblioteca é uma mudança local ao BuildingBlocks + `Directory.Packages.props`, não aos módulos.
- O logging do `LoggingChatClient` só inclui conteúdo de prompts/respostas em Trace/Debug nesta versão; em Information não há conteúdo.
- Ficar em 10.3.0 significa não ter correções/features das versões posteriores; o upgrade é deliberado e deve ser validado contra os pacotes instalados (as APIs mudam com frequência). A avaliação (Fase 3+) deve medir qualquer mudança de modelo/prompt antes e depois.
