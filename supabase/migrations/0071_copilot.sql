-- Orbit CRM — Copiloto (núcleo): conversas, uso de IA, preferências por pessoa

-- Preferências por pessoa -----------------------------------------------------
alter table public.profiles
  add column if not exists locale text not null default 'pt-BR'
    check (locale in ('pt-BR', 'de-DE')),
  add column if not exists time_zone text not null default 'America/Sao_Paulo',
  add column if not exists assistant_text_scale smallint not null default 100
    check (assistant_text_scale in (100, 125, 150));

grant update (locale, time_zone, assistant_text_scale)
  on public.profiles to authenticated;

-- Teto mensal por tenant ------------------------------------------------------
alter table public.assistant_settings
  add column if not exists monthly_budget_usd numeric(10, 2) not null default 30.00
    check (monthly_budget_usd >= 0);

-- Conversas -------------------------------------------------------------------
create table if not exists public.assistant_threads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text check (char_length(title) <= 120),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists assistant_threads_user_idx
  on public.assistant_threads (tenant_id, user_id, updated_at desc);

drop trigger if exists assistant_threads_set_updated_at on public.assistant_threads;
create trigger assistant_threads_set_updated_at
  before update on public.assistant_threads
  for each row execute function public.set_updated_at();

create table if not exists public.assistant_messages (
  id text primary key,
  thread_id uuid not null references public.assistant_threads (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  parts jsonb not null check (octet_length(parts::text) <= 65536),
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists assistant_messages_thread_idx
  on public.assistant_messages (thread_id, created_at);

drop trigger if exists assistant_messages_set_updated_at on public.assistant_messages;
create trigger assistant_messages_set_updated_at
  before update on public.assistant_messages
  for each row execute function public.set_updated_at();

-- Uso de IA (só inserção; o gasto sobrevive à exclusão da conversa/usuário) ----
create table if not exists public.assistant_usage (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  purpose text not null
    check (purpose in ('copilot', 'entity_assistant', 'briefing', 'seo')),
  thread_id uuid,
  model text,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cost_usd numeric(10, 6) not null default 0 check (cost_usd >= 0),
  cost_estimated boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists assistant_usage_tenant_idx
  on public.assistant_usage (tenant_id, created_at);

-- Resultado dos cartões de confirmação -----------------------------------------
create table if not exists public.assistant_tool_calls (
  tool_call_id text not null,
  message_id text not null references public.assistant_messages (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  tool text not null,
  status text not null check (status in ('pending', 'done', 'discarded', 'error')),
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (message_id, tool_call_id)
);

drop trigger if exists assistant_tool_calls_set_updated_at on public.assistant_tool_calls;
create trigger assistant_tool_calls_set_updated_at
  before update on public.assistant_tool_calls
  for each row execute function public.set_updated_at();

-- Custo do mês corrente (UTC) --------------------------------------------------
create or replace function public.assistant_month_cost(p_tenant uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_tenant_member(p_tenant) then
    raise exception 'Sem acesso ao tenant';
  end if;
  return coalesce(
    (
      select sum(u.cost_usd)
      from public.assistant_usage u
      where u.tenant_id = p_tenant
        and u.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
    ),
    0
  );
end;
$$;

revoke all on function public.assistant_month_cost(uuid) from public;
grant execute on function public.assistant_month_cost(uuid)
  to authenticated, service_role;

-- Grants ----------------------------------------------------------------------
grant select, insert, update, delete on public.assistant_threads to authenticated;
grant select, insert, update, delete on public.assistant_messages to authenticated;
grant select, insert, update on public.assistant_tool_calls to authenticated;
grant insert on public.assistant_usage to authenticated;
grant all on public.assistant_threads, public.assistant_messages,
  public.assistant_usage, public.assistant_tool_calls to service_role, postgres;

-- RLS -------------------------------------------------------------------------
alter table public.assistant_threads enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.assistant_usage enable row level security;
alter table public.assistant_tool_calls enable row level security;

create policy "assistant_threads_select" on public.assistant_threads
  for select to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_threads_insert" on public.assistant_threads
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_threads_update" on public.assistant_threads
  for update to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id))
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_threads_delete" on public.assistant_threads
  for delete to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id));

create policy "assistant_messages_select" on public.assistant_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.assistant_threads t
      where t.id = assistant_messages.thread_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_messages.tenant_id
    )
  );
create policy "assistant_messages_insert" on public.assistant_messages
  for insert to authenticated
  with check (
    exists (
      select 1 from public.assistant_threads t
      where t.id = assistant_messages.thread_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_messages.tenant_id
    )
  );
create policy "assistant_messages_update" on public.assistant_messages
  for update to authenticated
  using (
    exists (
      select 1 from public.assistant_threads t
      where t.id = assistant_messages.thread_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_messages.tenant_id
    )
  )
  with check (
    exists (
      select 1 from public.assistant_threads t
      where t.id = assistant_messages.thread_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_messages.tenant_id
    )
  );
create policy "assistant_messages_delete" on public.assistant_messages
  for delete to authenticated
  using (
    exists (
      select 1 from public.assistant_threads t
      where t.id = assistant_messages.thread_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_messages.tenant_id
    )
  );

create policy "assistant_usage_insert" on public.assistant_usage
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));

create policy "assistant_tool_calls_select" on public.assistant_tool_calls
  for select to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from public.assistant_messages m
      join public.assistant_threads t on t.id = m.thread_id
      where m.id = assistant_tool_calls.message_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_tool_calls.tenant_id
    )
  );
create policy "assistant_tool_calls_insert" on public.assistant_tool_calls
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.assistant_messages m
      join public.assistant_threads t on t.id = m.thread_id
      where m.id = assistant_tool_calls.message_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_tool_calls.tenant_id
    )
  );
create policy "assistant_tool_calls_update" on public.assistant_tool_calls
  for update to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from public.assistant_messages m
      join public.assistant_threads t on t.id = m.thread_id
      where m.id = assistant_tool_calls.message_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_tool_calls.tenant_id
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.assistant_messages m
      join public.assistant_threads t on t.id = m.thread_id
      where m.id = assistant_tool_calls.message_id
        and t.user_id = auth.uid()
        and t.tenant_id = assistant_tool_calls.tenant_id
    )
  );
