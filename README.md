# PoeChatBot

Projeto de estudo de AI Engineering: chatbot com RAG em C# / .NET 10, OpenAI (via Microsoft.Extensions.AI), PostgreSQL + pgvector e React. Monólito modular.

Regras e fases do projeto: veja [AGENTS.md](AGENTS.md). Decisões: [docs/decisions](docs/decisions).

## Rodar localmente

```bash
cp .env.example .env              # ajuste POSTGRES_PASSWORD
docker compose up -d postgres     # Postgres + pgvector
dotnet build
dotnet test tests/PoeChatBot.UnitTests
dotnet test tests/PoeChatBot.ArchitectureTests
dotnet run --project src/PoeChatBot.Host
curl http://localhost:5080/health   # Healthy
```

> **Nota (renomeação):** se houver um projeto/contêiner antigo `chatbot` rodando, derrube-o primeiro no diretório/contexto antigo com `docker compose down` (sem `-v`). A renomeação cria um volume novo `poechatbot_pgdata`; o volume antigo `chatbot_pgdata` fica órfão e não deve ser removido sem decisão explícita. Se existir um `.env` local, ajuste `POSTGRES_USER` e `POSTGRES_DB` para `poechatbot`.

Verificar a extensão no banco:

```bash
docker compose exec postgres psql -U poechatbot -d poechatbot -c "\dx vector"
```

## Segredos

Nunca commite chaves. A chave da OpenAI (a partir da Fase 0, parte 2):

```bash
dotnet user-secrets init --project src/PoeChatBot.Host
dotnet user-secrets set "OPENAI_API_KEY" "<sua-chave>" --project src/PoeChatBot.Host
```

## License

MIT. See [LICENSE](LICENSE).
