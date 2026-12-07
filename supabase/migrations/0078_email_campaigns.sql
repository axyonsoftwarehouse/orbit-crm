-- Campanhas de Cold Mail / Prospecção em lote por tenant com descadastro LGPD.

create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  subject text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  sent_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_email_campaigns_tenant
  on public.email_campaigns(tenant_id, created_at desc);

create table if not exists public.email_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  campaign_id uuid not null references public.email_campaigns(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  email text not null,
  name text not null,
  company text,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id, email)
);

create index if not exists idx_email_campaign_recipients_campaign
  on public.email_campaign_recipients(campaign_id);

create index if not exists idx_email_campaign_recipients_tenant
  on public.email_campaign_recipients(tenant_id);

create table if not exists public.email_unsubscribes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  email text not null,
  unsubscribed_at timestamptz not null default now(),
  unique (tenant_id, email)
);

create index if not exists idx_email_unsubscribes_tenant_email
  on public.email_unsubscribes(tenant_id, email);

-- Trigger updated_at em email_campaigns
create or replace function public.touch_email_campaigns_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_email_campaigns_updated_at on public.email_campaigns;
create trigger trg_email_campaigns_updated_at
  before update on public.email_campaigns
  for each row execute function public.touch_email_campaigns_updated_at();

-- RLS
alter table public.email_campaigns enable row level security;
alter table public.email_campaign_recipients enable row level security;
alter table public.email_unsubscribes enable row level security;

create policy "email_campaigns_select_member"
  on public.email_campaigns for select
  using (public.is_tenant_member(tenant_id));

create policy "email_campaigns_insert_member"
  on public.email_campaigns for insert
  with check (public.is_tenant_member(tenant_id));

create policy "email_campaigns_update_member"
  on public.email_campaigns for update
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

create policy "email_campaigns_delete_member"
  on public.email_campaigns for delete
  using (public.is_tenant_member(tenant_id));

create policy "email_campaign_recipients_select_member"
  on public.email_campaign_recipients for select
  using (public.is_tenant_member(tenant_id));

create policy "email_campaign_recipients_insert_member"
  on public.email_campaign_recipients for insert
  with check (public.is_tenant_member(tenant_id));

create policy "email_campaign_recipients_update_member"
  on public.email_campaign_recipients for update
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

create policy "email_campaign_recipients_delete_member"
  on public.email_campaign_recipients for delete
  using (public.is_tenant_member(tenant_id));

create policy "email_unsubscribes_select_member"
  on public.email_unsubscribes for select
  using (public.is_tenant_member(tenant_id));

create policy "email_unsubscribes_insert_member"
  on public.email_unsubscribes for insert
  with check (public.is_tenant_member(tenant_id));

create policy "email_unsubscribes_delete_member"
  on public.email_unsubscribes for delete
  using (public.is_tenant_member(tenant_id));
