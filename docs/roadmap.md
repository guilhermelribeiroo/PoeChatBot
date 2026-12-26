# Roadmap

Source of task order for the agents. The current phase is declared in `AGENTS.md`.

## How to use

- One task per `/next` run: the first unchecked task of the current phase, or the ID you pass.
- **Done when** is the acceptance baseline for the Planner. Anything beyond it is a follow-up, not scope.
- **Approval** lists what triggers the approval gate (see `AGENTS.md`).
- **Learn** is the learning goal. The final report must state in 2-3 lines what was decided and why.
- When all gates pass, the Developer ticks the checkbox (no other edit). Commit with `/commit`.
- A phase is finished when all its tasks are checked; then update "Current phase" in `AGENTS.md`.
- From Phase 3 on, retrieval changes are kept only if the evals improve (record before/after in an ADR).

---

## Phase 0: Skeleton, chat streaming, minimal UI

- [x] **P0.1 Solution skeleton**
  - Done when: solution, Host, BuildingBlocks, unit and architecture test projects, compose with pgvector, `/health`.
- [x] **P0.2 Chat module with SSE streaming**
  - Done when: `POST /api/chat/stream` streams the model answer through `IChatClient` with logging and telemetry pipeline; unit tests with a fake client; module architecture rules.
- [x] **P0.3 Configurable LLM provider**
  - Done when: `Ai:Endpoint` and `Ai:ApiKey` are optional; without an endpoint the key is required; with a local endpoint a placeholder key is used; unit tests cover both; Development settings point to Ollama (`qwen3:8b`); `AGENTS.md` stack and secrets sections updated.
  - Approval: none expected (no new packages).
  - Learn: provider abstraction behind `IChatClient`.
- [x] **P0.4 Harden the chat endpoint**
  - Done when: message length limit returns 400 ProblemDetails; SSE contract (data events, `done`, `error` with a generic message) documented in an ADR and implemented; a mid-stream failure emits `error`; `UserSecretsId` set in the Host; a test proves unhandled exceptions return `application/problem+json` 500 without internal details.
  - Approval: none.
  - Learn: designing a streaming contract and failure modes.
- [ ] **P0.5 Observability**
  - Done when: OTLP exporter configured via `OTEL_EXPORTER_OTLP_ENDPOINT`; Aspire Dashboard (standalone) in compose; a chat request shows a trace with the LLM call; an ADR records the pipeline order and what each layer sees; sensitive data capture stays disabled.
  - Approval: OpenTelemetry packages.
  - Learn: tracing LLM calls and middleware ordering.
- [x] **P0.6 Minimal React UI**
  - Done when: `web/` (Vite + React + TypeScript strict) chat screen consumes `/api/chat/stream`, shows tokens as they arrive, supports cancel and handles the `error` event; typed API client; CORS only in Development; lint, build and tests pass.
  - Approval: npm dependencies (list them with purpose).
  - Learn: consuming SSE with `fetch` + `ReadableStream`.
- [ ] **P0.7 Containerization**
  - Done when: Dockerfiles for Host and web; one `docker compose up` starts postgres, Host, web and the dashboard; the LLM endpoint and key come from environment; README run instructions updated.
  - Approval: none.
  - Learn: reaching Ollama on the host from a container (`host.docker.internal`).
- [ ] **P0.8 Automation**
  - Done when: `scripts/validate.ps1` is the documented default validation; the CI workflow is green on a PR; branch protection requires the checks; `/status`, `/next` and `/commit` documented in the README.
  - Approval: none.
  - Learn: one source of truth for validation (local, agents, CI).

## Phase 1: Persistence and context

- [ ] **P1.1 Persist conversations and messages**
  - Done when: `chat` schema, `ChatDbContext` and migration; endpoints to create, list and get conversations; messages store role, content, model, latency and token counts (nullable); integration tests with Testcontainers (pgvector image) pass.
  - Approval: EF Core and Npgsql packages, Testcontainers, new `IntegrationTests` project, schema.
  - Learn: module-owned schema and DbContext.
- [ ] **P1.2 Multi-turn with context window management**
  - Done when: history is sent to the model; a hand-written token budget trims the oldest messages and keeps the system prompt; the budget is configurable; unit tests with a fake client prove the trimming.
  - Approval: tokenizer package, only if needed.
  - Learn: context windows and truncation policies.
- [ ] **P1.3 Usage accounting**
  - Done when: token usage from responses is stored; an endpoint returns per-conversation totals; logs carry model, tokens and latency, never content.
  - Approval: none.
  - Learn: cost visibility.
- [ ] **P1.4 Structured output: conversation title**
  - Done when: a typed JSON title is generated after the first exchange; a parse failure falls back to a default title; tests cover valid and invalid output with a fake client.
  - Approval: none.
  - Learn: structured outputs and graceful fallback.
- [ ] **P1.5 UI: conversations**
  - Done when: sidebar lists conversations; opening one loads history and allows continuing; tests pass.
  - Approval: none.

## Phase 2: RAG v1

- [ ] **P2.1 Knowledge module and schema**
  - Done when: Knowledge and Knowledge.Contracts projects; `knowledge` schema with documents and chunks (content, content hash, `jsonb` metadata, `vector(N)` embedding, embedding model, embedding dimensions, `tsvector`); HNSW cosine index; migration; architecture tests updated.
  - Approval: new module, pgvector package, embedding model and dimensions (record in an ADR; N must be 2000 or less).
  - Learn: vector storage and index choice.
- [ ] **P2.2 Ingestion pipeline**
  - Done when: upload endpoint for `.txt` and `.md`; hand-written chunker (size and overlap configurable); idempotent by content hash; background job with visible status; batched embeddings through `IEmbeddingGenerator`; unit tests with a fake generator; an integration test proves idempotency.
  - Approval: none expected.
  - Learn: chunking and idempotent ingestion.
- [ ] **P2.3 Retrieval**
  - Done when: `IRetriever` in Knowledge.Contracts; hand-written cosine top-k query with a score threshold; integration test with known vectors; k and threshold in configuration.
  - Approval: none.
  - Learn: similarity search.
- [ ] **P2.4 Grounded answers with citations**
  - Done when: Chat uses `IRetriever` only through Contracts; retrieved text goes in a delimited context block treated as untrusted; answers cite their sources; "I don't know" when nothing passes the threshold; prompt in a versioned file; tests cover both paths with fakes.
  - Approval: none.
  - Learn: RAG prompting and prompt injection basics.
- [ ] **P2.5 UI: documents and citations**
  - Done when: upload with status; citations rendered in answers; tests pass.
  - Approval: none.

## Phase 3: Evaluation

- [ ] **P3.1 Evaluation module and dataset**
  - Done when: Evaluation and Contracts projects; dataset format (question, reference answer, expected source documents); 30-50 cases over the real documents, versioned in the repo.
  - Approval: new module.
  - Learn: building a golden set.
- [ ] **P3.2 Retrieval metrics**
  - Done when: a runner computes recall@k and MRR; each run is persisted with a config snapshot (embedding model, chunk size and overlap, k, threshold, prompt version); unit tests use known rankings.
  - Approval: none.
  - Learn: information retrieval metrics.
- [ ] **P3.3 Answer quality (LLM-as-judge)**
  - Done when: groundedness and relevance are scored by a judge model different from the generator; the judge is calibrated against at least 10 hand-labeled cases and the agreement is recorded; lives in `ChatBot.Evals`, manual runs only.
  - Approval: `Microsoft.Extensions.AI.Evaluation` packages if used; cost of judge calls.
  - Learn: judge reliability and bias.
- [ ] **P3.4 Baseline**
  - Done when: baseline numbers are recorded in an ADR; a compare-runs report shows deltas between two runs.
  - Approval: none.
  - Learn: measure before changing.

## Phase 4: Retrieval improvements (measured)

Every task: record eval metrics before and after in an ADR, and keep the change only if it improves them.

- [ ] **P4.1 Chunking experiments**
  - Done when: at least three size and overlap settings compared on the evals; best one adopted with the numbers in an ADR.
  - Approval: none.
- [ ] **P4.2 Hybrid search**
  - Done when: full-text (`tsvector`) and vector results fused with Reciprocal Rank Fusion; eval comparison recorded.
  - Approval: none.
- [ ] **P4.3 Reranking**
  - Done when: a reranking step behind an interface (cross-encoder or LLM-based); latency and quality trade-off recorded.
  - Approval: model or package if required.
- [ ] **P4.4 Conversation-aware query rewriting**
  - Done when: follow-up questions are rewritten into standalone queries before retrieval; eval cases for follow-ups added.
  - Approval: none.

## Phase 5: Tools and agents

- [ ] **P5.1 Function calling**
  - Done when: a typed `search_knowledge` tool is exposed through function invocation on `IChatClient`; the model decides when to call it; a unit test with a fake client emitting a tool call; tool spans visible in traces.
  - Approval: none.
  - Learn: tool calling mechanics.
- [ ] **P5.2 Agent with Microsoft Agent Framework**
  - Done when: package status (GA or preview) checked in the docs and pinned; an agent uses `search_knowledge`; compared with plain RAG on the evals, result recorded in an ADR.
  - Approval: Agent Framework packages (and any prerelease).
  - Learn: when an agent is worth its cost.
- [ ] **P5.3 Workflow with human approval**
  - Done when: workflow plan, retrieve, draft, critique; at least one sensitive action requires explicit approval; state persisted; tests cover approve and reject paths.
  - Approval: schema changes.
  - Learn: orchestration and human-in-the-loop.
- [ ] **P5.4 UI: steps and approvals**
  - Done when: UI shows tool calls and workflow steps, and an approval prompt.
  - Approval: none.

## Phase 6: Production hardening

- [ ] **P6.1 Prompt injection defenses**
  - Done when: a malicious-document test set added to the evals; mitigations documented and covered by tests.
  - Approval: none.
- [ ] **P6.2 PII handling**
  - Done when: PII is redacted from logs (and optionally at ingestion); tests prove it.
  - Approval: none.
- [ ] **P6.3 Access hardening**
  - Done when: authentication, rate limiting, request size limits, production CORS and `AllowedHosts` configured and tested.
  - Approval: authentication approach and packages.
- [ ] **P6.4 Caching and cost budget**
  - Done when: embedding cache; per-user daily token budget enforced; tests pass.
  - Approval: none.
- [ ] **P6.5 Resilience**
  - Done when: timeouts, retry and circuit breaker on LLM calls; model fallback (for example hosted to local); tests with a failing fake.
  - Approval: resilience package, if any.
- [ ] **P6.6 Per-document authorization in retrieval**
  - Done when: the access filter is part of the query, not applied after; an integration test proves a user cannot retrieve another user's chunks.
  - Approval: schema changes.
- [ ] **P6.7 Portfolio write-up**
  - Done when: README with architecture diagram, eval results, ADR index and demo instructions.
  - Approval: none.