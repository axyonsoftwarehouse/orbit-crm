-- Orbit CRM — Integrações externas (primeira: Easy Prospect).
--
-- integration_tokens: token de API por tenant, guardado só como hash SHA-256.
-- O valor em claro aparece uma vez, no script que cria o token.
-- integration_events: um registro por evento recebido, chave (source, event_id),
-- para que o reenvio do mesmo evento não grave nada duas vezes.
--
-- As duas tabelas ficam com RLS ligado e SEM políticas: só o service role lê e
-- grava. Nenhum usuário do app vê hash de token nem payload de integração.

create table if not exists public.integration_tokens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  token_hash text not null unique,
  scopes text[] not null check (
    cardinality(scopes) > 0 and scopes <@ array['read', 'write']::text[]
  ),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists integration_tokens_tenant_idx
  on public.integration_tokens (tenant_id);

alter table public.integration_tokens enable row level security;

create table if not exists public.integration_events (
  source text not null,
  event_id text not null check (char_length(event_id) between 1 and 100),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  type text not null,
  status text not null default 'processing'
    check (status in ('processing', 'done', 'skipped')),
  result jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  primary key (source, event_id)
);

create index if not exists integration_events_tenant_idx
  on public.integration_events (tenant_id, received_at desc);

alter table public.integration_events enable row level security;

-- Ticket aberto por integração (mensagem de contato do site da Easy Prospect).
alter table public.tickets drop constraint if exists tickets_source_check;
alter table public.tickets
  add constraint tickets_source_check
  check (source in ('staff', 'portal', 'email', 'integration'));
