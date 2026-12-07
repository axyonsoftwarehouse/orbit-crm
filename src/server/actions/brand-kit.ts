"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import { dbError } from "@/lib/db-error"
import { getActionI18n } from "@/lib/i18n/server-action"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { brandKitSchema } from "@/lib/validations/brand-kit"
import { brandAssetFolder } from "@/lib/storage-paths"
import { verifyUploadedFile } from "@/server/storage-quota"

export type BrandKitState = { error?: string; success?: string } | undefined

export async function saveBrandKitAction(
  _prevState: BrandKitState,
  formData: FormData,
): Promise<BrandKitState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const parsed = brandKitSchema.safeParse(
    {
      company_id: formData.get("company_id"),
      enforce_brand: formData.get("enforce_brand") === "on",
      primary_color: formData.get("primary_color") ?? "",
      secondary_color: formData.get("secondary_color") ?? "",
      accent_color: formData.get("accent_color") ?? "",
      tone_of_voice: formData.get("tone_of_voice") ?? "",
      visual_style: formData.get("visual_style") ?? "",
      audience: formData.get("audience") ?? "",
      guidelines: formData.get("guidelines") ?? "",
    },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { data: company } = await supabase
    .from("companies")
    .select("id")
    .eq("id", parsed.data.company_id)
    .eq("tenant_id", active.tenantId)
    .is("deleted_at", null)
    .maybeSingle()
  if (!company) return { error: t("recordNotFound") }

  const user = await getUser()
  const { error } = await supabase.from("company_brand_kits").upsert(
    {
      tenant_id: active.tenantId,
      company_id: parsed.data.company_id,
      enforce_brand: parsed.data.enforce_brand,
      primary_color: parsed.data.primary_color,
      secondary_color: parsed.data.secondary_color,
      accent_color: parsed.data.accent_color,
      tone_of_voice: parsed.data.tone_of_voice,
      visual_style: parsed.data.visual_style,
      audience: parsed.data.audience,
      guidelines: parsed.data.guidelines,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "company_id" },
  )

  if (error) return dbError("company_brand_kits", error, t("operationFailed"))

  revalidatePath(`/app/clientes/${parsed.data.company_id}`)
  return { success: t("brandKit.saved") }
}

export async function registerBrandAssetAction(input: {
  companyId: string
  storagePath: string
  fileName: string
  mimeType: string
  title?: string
  note?: string
  isReference?: boolean
}): Promise<{ error?: string }> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  if (
    !input.storagePath.startsWith(
      brandAssetFolder(active.tenantId, input.companyId),
    )
  ) {
    return { error: t("invalidFilePath") }
  }

  const isVideo = input.mimeType.startsWith("video/")
  const isImage = input.mimeType.startsWith("image/")
  if (!isImage && !isVideo) return { error: t("storage.mediaOnly") }

  const supabase = await createClient()
  const verified = await verifyUploadedFile(supabase, {
    bucket: "brand_assets",
    table: "company_brand_assets",
    path: input.storagePath,
    tenantId: active.tenantId,
  })
  if ("error" in verified) return { error: verified.error }

  const user = await getUser()
  const title = (input.title?.trim() || input.fileName).slice(0, 120)
  const note = input.note?.trim().slice(0, 300) || null

  const { error } = await supabase.from("company_brand_assets").insert({
    tenant_id: active.tenantId,
    company_id: input.companyId,
    kind: isVideo ? "video" : "image",
    title,
    note,
    storage_path: input.storagePath,
    file_name: input.fileName,
    mime_type: input.mimeType,
    size_bytes: verified.size,
    is_reference: input.isReference ?? true,
    created_by: user?.id ?? null,
  })

  if (error) return dbError("company_brand_assets", error, t("operationFailed"))

  revalidatePath(`/app/clientes/${input.companyId}`)
  return {}
}

export async function toggleBrandAssetReferenceAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const companyId = String(formData.get("company_id") ?? "")
  const next = formData.get("is_reference") === "1"
  if (!id || !companyId) return

  const supabase = await createClient()
  await supabase
    .from("company_brand_assets")
    .update({ is_reference: next })
    .eq("id", id)
    .eq("company_id", companyId)
    .eq("tenant_id", active.tenantId)

  revalidatePath(`/app/clientes/${companyId}`)
}

export async function deleteBrandAssetAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const companyId = String(formData.get("company_id") ?? "")
  if (!id || !companyId) return

  const supabase = await createClient()
  const { data: asset } = await supabase
    .from("company_brand_assets")
    .select("storage_path")
    .eq("id", id)
    .eq("company_id", companyId)
    .eq("tenant_id", active.tenantId)
    .maybeSingle()

  if (!asset) return

  await supabase.storage.from("brand_assets").remove([asset.storage_path])
  await supabase
    .from("company_brand_assets")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath(`/app/clientes/${companyId}`)
}
