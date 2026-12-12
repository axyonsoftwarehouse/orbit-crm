-- Orbit CRM — automações: regra, execução e sugestão pendente

create table if not exists public.automation_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  scope text not null check (scope in ('tenant', 'user')),
  user_id uuid references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 3 and 120),
  description text not null check (char_length(description) between 10 and 2000),
  definition jsonb not null check (octet_length(definition::text) <= 8000),
  mode text not null default 'suggest' check (mode in ('suggest', 'act')),
  status text not null default 'active' check (status in ('active', 'paused')),
  daily_limit smallint not null default 20 check (daily_limit between 1 and 200),
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'user') = (user_id is not null))
);

create index if not exists automation_rules_tenant_idx
  on public.automation_rules (tenant_id, status, updated_at desc);

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rule_id uuid not null references public.automation_rules (id) on delete cascade,
  event_id text not null,
  entity_type text not null,
  entity_id uuid not null,
  mode text not null check (mode in ('suggest', 'act')),
  matched boolean not null default true,
  action text,
  result jsonb,
  error text,
  duration_ms integer not null default 0 check (duration_ms >= 0),
  created_at timestamptz not null default now(),
  unique (rule_id, event_id)
);

create index if not exists automation_runs_tenant_idx
  on public.automation_runs (tenant_id, created_at desc);
create index if not exists automation_runs_rule_idx
  on public.automation_runs (rule_id, created_at desc);

create table if not exists public.automation_suggestions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rule_id uuid not null references public.automation_rules (id) on delete cascade,
  run_id uuid not null references public.automation_runs (id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  params jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (run_id)
);

create index if not exists automation_suggestions_pending_idx
  on public.automation_suggestions (tenant_id, status, created_at desc);

drop trigger if exists automation_settings_set_updated_at on public.automation_settings;
create trigger automation_settings_set_updated_at
  before update on public.automation_settings
  for each row execute function public.set_updated_at();

drop trigger if exists automation_rules_set_updated_at on public.automation_rules;
create trigger automation_rules_set_updated_at
  before update on public.automation_rules
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.automation_rules to authenticated;
grant select, insert, update on public.automation_runs to authenticated;
grant select, insert, update on public.automation_suggestions to authenticated;
grant select, update on public.automation_settings to authenticated;
grant all on public.automation_settings, public.automation_rules,
  public.automation_runs, public.automation_suggestions to service_role, postgres;

alter table public.automation_settings enable row level security;
alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;
alter table public.automation_suggestions enable row level security;

create policy "automation_settings_select" on public.automation_settings
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "automation_settings_update" on public.automation_settings
  for update to authenticated
  using (exists (select 1 from public.memberships m
                 where m.tenant_id = automation_settings.tenant_id
                   and m.user_id = auth.uid() and m.status = 'active'
                   and m.role in ('owner', 'admin')))
  with check (exists (select 1 from public.memberships m
                      where m.tenant_id = automation_settings.tenant_id
                        and m.user_id = auth.uid() and m.status = 'active'
                        and m.role in ('owner', 'admin')));

create policy "automation_rules_select" on public.automation_rules
  for select to authenticated
  using (public.is_tenant_member(tenant_id)
         and (scope = 'tenant' or user_id = auth.uid()));
create policy "automation_rules_insert" on public.automation_rules
  for insert to authenticated
  with check (created_by = auth.uid()
              and public.is_tenant_member(tenant_id)
              and (scope = 'user' and user_id = auth.uid()
                   or scope = 'tenant' and exists (
                     select 1 from public.memberships m
                     where m.tenant_id = automation_rules.tenant_id
                       and m.user_id = auth.uid() and m.status = 'active'
                       and m.role in ('owner', 'admin'))));
create policy "automation_rules_update" on public.automation_rules
  for update to authenticated
  using (public.is_tenant_member(tenant_id)
         and (created_by = auth.uid() or exists (
           select 1 from public.memberships m
           where m.tenant_id = automation_rules.tenant_id
             and m.user_id = auth.uid() and m.status = 'active'
             and m.role in ('owner', 'admin'))));
create policy "automation_rules_delete" on public.automation_rules
  for delete to authenticated
  using (created_by = auth.uid() or exists (
           select 1 from public.memberships m
           where m.tenant_id = automation_rules.tenant_id
             and m.user_id = auth.uid() and m.status = 'active'
             and m.role in ('owner', 'admin')));

create policy "automation_runs_select" on public.automation_runs
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "automation_runs_insert" on public.automation_runs
  for insert to authenticated with check (public.is_tenant_member(tenant_id));
create policy "automation_runs_update" on public.automation_runs
  for update to authenticated using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

create policy "automation_suggestions_select" on public.automation_suggestions
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "automation_suggestions_insert" on public.automation_suggestions
  for insert to authenticated with check (public.is_tenant_member(tenant_id));
create policy "automation_suggestions_update" on public.automation_suggestions
  for update to authenticated using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));
