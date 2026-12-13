-- Orbit CRM — Remetente de e-mail por tenant
--
-- Campanhas e e-mails do tenant (convites, orçamentos, faturas) saem com o
-- remetente do próprio tenant, quando a plataforma cadastrou um. Sem ele, vale o
-- EMAIL_FROM global. O domínio do endereço precisa estar verificado no Resend
-- da plataforma; o Resend recusa o envio se não estiver.
--
-- Só o super-admin altera: um tenant que escolhesse o próprio endereço poderia
-- enviar como outro tenant cujo domínio a plataforma verificou.
--
-- Numerada 0084 para vir depois das 0080–0083 do branch de automações.

alter table public.tenants
  add column if not exists email_from_name text,
  add column if not exists email_from_address text;

alter table public.tenants
  drop constraint if exists tenants_email_from_address_format;
alter table public.tenants
  add constraint tenants_email_from_address_format check (
    email_from_address is null
    or email_from_address ~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
  );

-- O nome entra no cabeçalho "Nome <endereço>": sem < > " nem quebra de linha.
alter table public.tenants
  drop constraint if exists tenants_email_from_name_format;
alter table public.tenants
  add constraint tenants_email_from_name_format check (
    email_from_name is null
    or (
      char_length(email_from_name) between 1 and 80
      and email_from_name !~ '[<>"\r\n]'
    )
  );

create or replace function public.protect_tenant_platform_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    if new.status is distinct from old.status
      or new.plan_id is distinct from old.plan_id
      or new.plan_status is distinct from old.plan_status
      or new.trial_ends_at is distinct from old.trial_ends_at
      or new.subscription_ends_at is distinct from old.subscription_ends_at
      or new.email_from_name is distinct from old.email_from_name
      or new.email_from_address is distinct from old.email_from_address
    then
      raise exception 'status, plano e remetente do tenant são gerenciados pela plataforma';
    end if;
  end if;
  return new;
end;
$$;
