# 0003 — Server action revalida sessão e tenant a cada chamada

**Status:** Aceita

## Contexto

Server action é endpoint público: o cliente pode chamar com qualquer payload, e o `id` que veio da tela não prova nada. Se a checagem fica só na página que renderizou o botão, quem monta a requisição à mão passa por cima dela.

## Decisão

Toda server action em `src/server/actions/` revalida a sessão e a empresa ativa antes de tocar em dado. Nenhum `tenant_id`, `user_id` ou papel vindo do cliente é aceito como verdade: todos são derivados de `src/lib/auth.ts` e `src/lib/tenant.ts`. Quem precisa da `service role` passa por um fluxo controlado e registra o motivo.

## Consequências

- Fácil: a regra vale para todo mundo e o teste de RLS cobre o pior caso.
- Caro: cada action carrega ida e volta extra para validar; e a checagem repetida é fácil de esquecer numa action nova.

## Enforced by

**Não fiscalizado.** Os testes `actions-*.test.ts` cobrem actions específicas, mas nenhum teste percorre as actions e falha quando uma nasce sem checagem. A regra vale por revisão, e este ADR é o lembrete de que a garantia é humana, não automática.

## Supersede

Nenhum.
