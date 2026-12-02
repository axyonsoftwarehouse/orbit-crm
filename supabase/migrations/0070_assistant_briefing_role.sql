-- Orbit CRM — Assistente do tenant: papel usado no briefing em cache
--
-- O cache é por (tenant_id, user_id, briefing_date). Sem o papel, um usuário
-- rebaixado de owner/admin para member continuaria vendo itens financeiros no
-- briefing do dia. O default 'member' é fail-closed para linhas antigas.

alter table public.assistant_briefings
  add column if not exists role text not null default 'member'
  check (role in ('owner', 'admin', 'member'));
