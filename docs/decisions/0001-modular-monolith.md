# 0001. Monólito modular

Status: aceito

## Contexto
Projeto de estudo de AI Engineering. As partes que mais mudam são modelo, prompts e estratégia de retrieval, não a topologia de deploy.

## Decisão
Começar com um monólito modular (um único Host) com módulos de fronteiras explícitas: cada módulo expõe um projeto `Contracts` público, mantém o resto `internal`, possui seu schema e seu `DbContext`, e só conversa com outros módulos pelos `Contracts`. As regras são verificadas por testes de arquitetura (NetArchTest).

## Consequências
- Um deploy, uma transação de desenvolvimento, sem custo de rede entre módulos.
- Fronteiras preservadas para extração futura, se algum dia for necessária.
- Disciplina de fronteira depende dos testes de arquitetura, não do compilador.
