-- Orbit CRM — ligar/desligar automações por tenant
-- A UI precisa criar a linha de settings; só owner/admin pode.

grant insert on public.automation_settings to authenticated;

create policy "automation_settings_insert" on public.automation_settings
  for insert to authenticated
  with check (
    public.is_tenant_member(tenant_id)
    and exists (
      select 1 from public.memberships m
      where m.tenant_id = automation_settings.tenant_id
        and m.user_id = auth.uid() and m.status = 'active'
        and m.role in ('owner', 'admin'))
  );
