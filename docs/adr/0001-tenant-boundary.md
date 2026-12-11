# 0001 — O tenant é a fronteira de dados, e quem a impõe é o banco

**Status:** Aceita

## Contexto

O Orbit é um SaaS multi-tenant: um deploy atende várias empresas, e o mesmo banco guarda os dados de todas. Filtrar por `tenant_id` só na aplicação falha do jeito pior — a query esquecida não aparece em revisão, o teste roda com um tenant só e passa, e o vazamento aparece quando alguém cria o segundo.

## Decisão

Toda tabela de negócio carrega `tenant_id` e é protegida por RLS no Postgres. A aplicação usa a `anon key`; a `service role`, que ignora RLS, só aparece em fluxos controlados. A sessão é resolvida em `src/middleware.ts`, e a empresa ativa da pessoa vem de `src/lib/tenant.ts`.

Nunca confie em `tenant_id` vindo do cliente: ele é derivado da sessão, nunca do payload.

## Consequências

- Fácil: um erro de query não vira vazamento, porque o banco filtra.
- Caro: toda tabela nova precisa de policy, e o teste de RLS precisa de banco local no CI.

## Enforced by

`tests/rls/isolation.test.ts`, rodando contra Supabase local no `.github/workflows/rls.yml`. Ele cria dois tenants e verifica que um não enxerga o outro.

## Supersede

Nenhum.
