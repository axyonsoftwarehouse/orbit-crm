-- Orbit CRM — automações também consomem IA: inclui o propósito no uso

alter table public.assistant_usage
  drop constraint if exists assistant_usage_purpose_check;
alter table public.assistant_usage
  add constraint assistant_usage_purpose_check
  check (purpose in ('copilot', 'entity_assistant', 'briefing', 'seo', 'automation'));
