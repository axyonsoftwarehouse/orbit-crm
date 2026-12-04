-- Orbit CRM — Notificações push: inscrições, fila de envio e lembrete de compromissos

-- Inscrições (uma por navegador/aparelho) -------------------------------------
-- Gravadas só pela service role; a pessoa lê e apaga as próprias.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count int not null default 0
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
grant all on public.push_subscriptions to postgres;

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_select" on public.push_subscriptions;
create policy "push_subscriptions_select" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "push_subscriptions_delete" on public.push_subscriptions;
create policy "push_subscriptions_delete" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

-- Fila de envio (só a service role) -------------------------------------------
create table if not exists public.push_queue (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  notification_id uuid not null unique
    references public.notifications (id) on delete cascade,
  send_after timestamptz not null default now(),
  attempts int not null default 0,
  claimed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create index if not exists push_queue_due_idx
  on public.push_queue (send_after);

revoke all on public.push_queue from anon, authenticated;
grant all on public.push_queue to service_role;
grant all on public.push_queue to postgres;

-- RLS ligada e sem policy: ninguém além da service role acessa.
alter table public.push_queue enable row level security;

-- Toda notificação nova de quem tem inscrição entra na fila -------------------
create or replace function public.enqueue_push_for_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.push_subscriptions s where s.user_id = new.user_id
  ) then
    insert into public.push_queue (tenant_id, user_id, notification_id, send_after)
    values (new.tenant_id, new.user_id, new.id, now())
    on conflict (notification_id) do nothing;
  end if;
  return new;
end;
$$;

revoke execute on function public.enqueue_push_for_notification()
  from public, anon, authenticated;

drop trigger if exists notifications_enqueue_push on public.notifications;
create trigger notifications_enqueue_push
  after insert on public.notifications
  for each row execute function public.enqueue_push_for_notification();

-- Reivindicação atômica (sem duplicar entre after() e cron) -------------------
create or replace function public.claim_push_queue(
  p_user_id uuid default null,
  p_limit int default 100
)
returns setof public.push_queue
language sql
security definer
set search_path = public
as $$
  update public.push_queue
     set claimed_at = now(),
         attempts = attempts + 1
   where id in (
     select id
       from public.push_queue
      where send_after <= now()
        and (claimed_at is null or claimed_at < now() - interval '5 minutes')
        and (p_user_id is null or user_id = p_user_id)
      order by send_after
      limit p_limit
        for update skip locked
   )
  returning *;
$$;

revoke execute on function public.claim_push_queue(uuid, int)
  from public, anon, authenticated;
grant execute on function public.claim_push_queue(uuid, int) to service_role;

-- Lembrete de compromisso -----------------------------------------------------
alter table public.calendar_events
  add column if not exists reminded_at timestamptz;

create or replace function public.calendar_events_reset_reminded()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.start_at is distinct from old.start_at then
    new.reminded_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists calendar_events_reset_reminded on public.calendar_events;
create trigger calendar_events_reset_reminded
  before update on public.calendar_events
  for each row execute function public.calendar_events_reset_reminded();
