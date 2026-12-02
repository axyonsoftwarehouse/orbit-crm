-- Orbit CRM — Assistente do tenant: fase 1 (Hoje)

create table if not exists public.assistant_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  enabled boolean not null default false,
  briefing_enabled boolean not null default true,
  chat_enabled boolean not null default false,
  autonomy_enabled boolean not null default false,
  monthly_token_budget integer,
  daily_action_cap integer not null default 10,
  quiet_hours text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists assistant_settings_set_updated_at on public.assistant_settings;
create trigger assistant_settings_set_updated_at
  before update on public.assistant_settings
  for each row execute function public.set_updated_at();

create table if not exists public.assistant_briefings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  briefing_date date not null,
  payload jsonb not null,
  source text not null check (source in ('ai', 'fallback')),
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists assistant_briefings_day_key
  on public.assistant_briefings (tenant_id, user_id, briefing_date);
create index if not exists assistant_briefings_user_idx
  on public.assistant_briefings (user_id, briefing_date desc);

create table if not exists public.assistant_feedback (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  briefing_id uuid references public.assistant_briefings (id) on delete set null,
  item_key text,
  action text not null check (
    action in ('viewed', 'clicked', 'dismissed', 'regenerated', 'accepted', 'declined')
  ),
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists assistant_feedback_briefing_idx
  on public.assistant_feedback (briefing_id, action);
create index if not exists assistant_feedback_user_idx
  on public.assistant_feedback (user_id, created_at desc);

grant select, insert, update on public.assistant_settings to authenticated;
grant select, insert, update on public.assistant_briefings to authenticated;
grant select, insert on public.assistant_feedback to authenticated;
grant all on public.assistant_settings, public.assistant_briefings,
  public.assistant_feedback to service_role, postgres;

alter table public.assistant_settings enable row level security;
alter table public.assistant_briefings enable row level security;
alter table public.assistant_feedback enable row level security;

create policy "assistant_settings_select" on public.assistant_settings
  for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_super_admin());
create policy "assistant_settings_insert" on public.assistant_settings
  for insert to authenticated
  with check (
    public.has_tenant_role(tenant_id, array['owner', 'admin'])
    or public.is_super_admin()
  );
create policy "assistant_settings_update" on public.assistant_settings
  for update to authenticated
  using (
    public.has_tenant_role(tenant_id, array['owner', 'admin'])
    or public.is_super_admin()
  )
  with check (
    public.has_tenant_role(tenant_id, array['owner', 'admin'])
    or public.is_super_admin()
  );

create policy "assistant_briefings_select" on public.assistant_briefings
  for select to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_briefings_insert" on public.assistant_briefings
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_briefings_update" on public.assistant_briefings
  for update to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id))
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));

create policy "assistant_feedback_select" on public.assistant_feedback
  for select to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_feedback_insert" on public.assistant_feedback
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_tenant_member(tenant_id)
    and (
      briefing_id is null
      or exists (
        select 1
        from public.assistant_briefings b
        where b.id = assistant_feedback.briefing_id
          and b.user_id = assistant_feedback.user_id
          and b.tenant_id = assistant_feedback.tenant_id
      )
    )
  );
