import { createClient } from "@/lib/supabase/server"

export type CompanyBrandKit = {
  company_id: string
  tenant_id: string
  enforce_brand: boolean
  primary_color: string | null
  secondary_color: string | null
  accent_color: string | null
  tone_of_voice: string | null
  visual_style: string | null
  audience: string | null
  guidelines: string | null
  updated_at: string
}

export type CompanyBrandAsset = {
  id: string
  company_id: string
  kind: "image" | "video"
  title: string
  note: string | null
  storage_path: string
  file_name: string
  mime_type: string | null
  size_bytes: number | null
  is_reference: boolean
  created_at: string
  signedUrl: string | null
}

export async function getCompanyBrandKit(
  tenantId: string,
  companyId: string,
): Promise<CompanyBrandKit | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("company_brand_kits")
    .select(
      "company_id, tenant_id, enforce_brand, primary_color, secondary_color, accent_color, tone_of_voice, visual_style, audience, guidelines, updated_at",
    )
    .eq("tenant_id", tenantId)
    .eq("company_id", companyId)
    .maybeSingle()

  return (data as CompanyBrandKit | null) ?? null
}

export async function listCompanyBrandAssets(
  tenantId: string,
  companyId: string,
): Promise<CompanyBrandAsset[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("company_brand_assets")
    .select(
      "id, company_id, kind, title, note, storage_path, file_name, mime_type, size_bytes, is_reference, created_at",
    )
    .eq("tenant_id", tenantId)
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })

  const rows = (data ?? []) as Omit<CompanyBrandAsset, "signedUrl">[]
  if (rows.length === 0) return []

  const { data: signed } = await supabase.storage
    .from("brand_assets")
    .createSignedUrls(
      rows.map((row) => row.storage_path),
      3600,
    )
  const urlByPath = new Map(
    (signed ?? []).map((item) => [item.path, item.signedUrl]),
  )

  return rows.map((row) => ({
    ...row,
    kind: row.kind === "video" ? "video" : "image",
    signedUrl: urlByPath.get(row.storage_path) ?? null,
  }))
}
