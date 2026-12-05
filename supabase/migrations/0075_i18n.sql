-- Orbit CRM — Tradução: idioma "en" no perfil e idioma do convite

-- Troca o check de profiles.locale (qualquer check que cubra a coluna) --------
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.profiles'::regclass
      and con.contype = 'c'
      and att.attname = 'locale'
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.profiles
  add constraint profiles_locale_check
    check (locale in ('pt-BR', 'de-DE', 'en'));

-- Idioma do convite (usado no e-mail e como idioma inicial de quem aceita) ----
alter table public.invitations
  add column if not exists locale text not null default 'pt-BR'
    check (locale in ('pt-BR', 'de-DE', 'en'));
