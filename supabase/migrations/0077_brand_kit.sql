-- Orbit CRM — Kit de Marca e Biblioteca de Mídia/Referências por cliente

create table if not exists public.company_brand_kits (
  company_id uuid primary key references public.companies (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  enforce_brand boolean not null default true,
  primary_color text,
  secondary_color text,
  accent_color text,
  tone_of_voice text,
  visual_style text,
  audience text,
  guidelines text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists company_brand_kits_tenant_idx
  on public.company_brand_kits (tenant_id);

grant select, insert, update, delete on public.company_brand_kits to authenticated;
grant all on public.company_brand_kits to service_role, postgres;

alter table public.company_brand_kits enable row level security;

create policy "company_brand_kits_select" on public.company_brand_kits
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "company_brand_kits_insert" on public.company_brand_kits
  for insert to authenticated
  with check (public.is_tenant_member(tenant_id));
create policy "company_brand_kits_update" on public.company_brand_kits
  for update to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));
create policy "company_brand_kits_delete" on public.company_brand_kits
  for delete to authenticated using (public.is_tenant_member(tenant_id));

create table if not exists public.company_brand_assets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  title text not null,
  note text,
  storage_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  is_reference boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists company_brand_assets_storage_path_key
  on public.company_brand_assets (tenant_id, storage_path);
create index if not exists company_brand_assets_company_idx
  on public.company_brand_assets (company_id, created_at desc);

grant select, insert, update, delete on public.company_brand_assets to authenticated;
grant all on public.company_brand_assets to service_role, postgres;

alter table public.company_brand_assets enable row level security;

create policy "company_brand_assets_select" on public.company_brand_assets
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "company_brand_assets_insert" on public.company_brand_assets
  for insert to authenticated
  with check (
    public.is_tenant_member(tenant_id)
    and public.storage_path_tenant(storage_path) = tenant_id
  );
create policy "company_brand_assets_update" on public.company_brand_assets
  for update to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));
create policy "company_brand_assets_delete" on public.company_brand_assets
  for delete to authenticated using (public.is_tenant_member(tenant_id));

insert into storage.buckets (id, name, public)
values ('brand_assets', 'brand_assets', false)
on conflict (id) do nothing;

create policy "brand_assets_obj_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'brand_assets'
    and public.is_tenant_member(public.storage_path_tenant(name))
  );

create policy "brand_assets_obj_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'brand_assets'
    and public.is_tenant_member(public.storage_path_tenant(name))
  );

create policy "brand_assets_obj_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'brand_assets'
    and public.is_tenant_member(public.storage_path_tenant(name))
  );
