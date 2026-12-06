-- Orbit CRM — Tradução (etapa 2): idioma do cliente, do contato e do convite do portal

-- Idioma padrão da empresa/cliente (inglês por padrão para comunicação externa)
alter table public.companies
  add column if not exists locale text not null default 'en'
    check (locale in ('pt-BR', 'de-DE', 'en'));

-- Idioma opcional do contato (quando definido, sobrescreve o da empresa)
alter table public.contacts
  add column if not exists locale text null
    check (locale is null or locale in ('pt-BR', 'de-DE', 'en'));

-- Idioma do convite do portal (usado no e-mail, na tela de aceite e como idioma inicial do perfil)
alter table public.portal_invitations
  add column if not exists locale text not null default 'en'
    check (locale in ('pt-BR', 'de-DE', 'en'));
