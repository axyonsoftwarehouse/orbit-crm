-- Orbit CRM — correções da auditoria de 07/12/2026

-- 1) Excluir um tenant apaga as linhas filhas em cascata; o trigger de
--    auditoria tentava registrar essas exclusões num tenant que já não existe e
--    a FK de activity_log barrava tudo.
create or replace function public.log_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid;
  v_entity_id uuid;
begin
  if tg_op = 'DELETE' then
    v_tenant := old.tenant_id;
    v_entity_id := old.id;
  else
    v_tenant := new.tenant_id;
    v_entity_id := new.id;
  end if;

  if exists (select 1 from public.tenants where id = v_tenant) then
    insert into public.activity_log (tenant_id, actor_id, entity, entity_id, action)
    values (v_tenant, auth.uid(), tg_table_name, v_entity_id, lower(tg_op));
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- 2) A cota `storage_mb` passa a contar a biblioteca de marca.
create or replace function public.tenant_storage_bytes(p_tenant uuid)
returns bigint
language sql
stable
security invoker
set search_path = public
as $$
  select
    coalesce((select sum(size_bytes) from public.attachments where tenant_id = p_tenant), 0)
    + coalesce((select sum(size_bytes) from public.social_media where tenant_id = p_tenant), 0)
    + coalesce((select sum(size_bytes) from public.company_brand_assets where tenant_id = p_tenant), 0);
$$;

-- 3) Grants explícitos das campanhas, como nas demais tabelas (a 0078 dependia
--    dos privilégios padrão do projeto).
grant select, insert, update, delete
  on public.email_campaigns, public.email_campaign_recipients to authenticated;
grant select, insert, delete on public.email_unsubscribes to authenticated;
grant all on public.email_campaigns, public.email_campaign_recipients,
  public.email_unsubscribes to service_role, postgres;
