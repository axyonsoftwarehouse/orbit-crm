-- Orbit CRM — correções de automações apontadas na revisão
-- 1) membro não pode forjar `mode = 'act'` nem promover regra a escopo tenant
-- 2) sugestão pode ter mais de uma linha por run (uma por ação)
-- 3) log de execução só é escrito pelo service role (cron)

-- 1) RLS de automation_rules ------------------------------------------------
drop policy if exists "automation_rules_insert" on public.automation_rules;
drop policy if exists "automation_rules_update" on public.automation_rules;

create policy "automation_rules_insert" on public.automation_rules
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.is_tenant_member(tenant_id)
    and (
      scope = 'user' and user_id = auth.uid() and mode = 'suggest'
      or scope = 'tenant' and exists (
        select 1 from public.memberships m
        where m.tenant_id = automation_rules.tenant_id
          and m.user_id = auth.uid() and m.status = 'active'
          and m.role in ('owner', 'admin'))
    )
  );

create policy "automation_rules_update" on public.automation_rules
  for update to authenticated
  using (public.is_tenant_member(tenant_id)
         and (created_by = auth.uid() or exists (
           select 1 from public.memberships m
           where m.tenant_id = automation_rules.tenant_id
             and m.user_id = auth.uid() and m.status = 'active'
             and m.role in ('owner', 'admin'))))
  with check (
    public.is_tenant_member(tenant_id)
    and (
      exists (
        select 1 from public.memberships m
        where m.tenant_id = automation_rules.tenant_id
          and m.user_id = auth.uid() and m.status = 'active'
          and m.role in ('owner', 'admin'))
      or (
        scope = 'user' and user_id = auth.uid() and mode = 'suggest'
      )
    )
  );

-- 2) uma sugestão por (run, ação) -------------------------------------------
alter table public.automation_suggestions
  drop constraint if exists automation_suggestions_run_id_key;
alter table public.automation_suggestions
  add constraint automation_suggestions_run_action_key unique (run_id, action);

-- 3) log de execução é escrito só pelo service role -------------------------
drop policy if exists "automation_runs_insert" on public.automation_runs;
drop policy if exists "automation_runs_update" on public.automation_runs;
revoke insert, update on public.automation_runs from authenticated;
grant select on public.automation_runs to authenticated;
