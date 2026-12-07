"use server"

import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { getActionI18n } from "@/lib/i18n/server-action"
import { logger } from "@/lib/logger"
import { checkStorageLimit } from "@/server/plan-limits"
import {
  attachmentEntityTable,
  BRAND_IMAGE_MAX_BYTES,
  BRAND_VIDEO_MAX_BYTES,
  SOCIAL_IMAGE_MAX_BYTES,
  storageObjectPath,
} from "@/lib/storage-paths"

export type UploadUrlInput = (
  | { kind: "attachment"; entityType: string; entityId: string }
  | { kind: "social_media"; postId: string }
  | { kind: "brand_asset"; companyId: string }
) & { fileName: string; mimeType: string; sizeBytes: number }

export type UploadUrlResult =
  { error: string } | { bucket: string; path: string; token: string }

/**
 * Prepara o upload de um arquivo: valida empresa, entidade e cota, monta o
 * caminho no servidor e devolve uma URL assinada de uso único. O navegador
 * sobe o arquivo com `uploadToSignedUrl`, sem precisar da sessão (os cookies
 * de sessão são httpOnly e o cliente Supabase do navegador é anônimo).
 */
export async function createUploadUrlAction(
  input: UploadUrlInput,
): Promise<UploadUrlResult> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes < 0) {
    return { error: t("storage.invalidFile") }
  }

  const supabase = await createClient()
  let bucket: string
  let folder: string

  if (input.kind === "attachment") {
    const table = attachmentEntityTable(input.entityType)
    if (!table) return { error: t("invalidEntity") }
    const { data: entity } = await supabase
      .from(table)
      .select("id")
      .eq("id", input.entityId)
      .eq("tenant_id", active.tenantId)
      .is("deleted_at", null)
      .maybeSingle()
    if (!entity) return { error: t("recordNotFound") }
    bucket = "attachments"
    folder = `${input.entityType}/${input.entityId}`
  } else if (input.kind === "social_media") {
    if (!input.mimeType.startsWith("image/")) {
      return { error: t("storage.imagesOnly") }
    }
    if (input.sizeBytes > SOCIAL_IMAGE_MAX_BYTES) {
      return { error: t("storage.imageTooLarge") }
    }
    const { data: post } = await supabase
      .from("social_posts")
      .select("id")
      .eq("id", input.postId)
      .eq("tenant_id", active.tenantId)
      .is("deleted_at", null)
      .maybeSingle()
    if (!post) return { error: t("storage.invalidPost") }
    bucket = "social_media"
    folder = `social/${input.postId}`
  } else {
    const isImage = input.mimeType.startsWith("image/")
    const isVideo = input.mimeType.startsWith("video/")
    if (!isImage && !isVideo) {
      return { error: t("storage.mediaOnly") }
    }
    const maxBytes = isVideo ? BRAND_VIDEO_MAX_BYTES : BRAND_IMAGE_MAX_BYTES
    if (input.sizeBytes > maxBytes) {
      return {
        error: isVideo
          ? t("storage.videoTooLarge")
          : t("storage.imageTooLarge"),
      }
    }
    const { data: company } = await supabase
      .from("companies")
      .select("id")
      .eq("id", input.companyId)
      .eq("tenant_id", active.tenantId)
      .is("deleted_at", null)
      .maybeSingle()
    if (!company) return { error: t("recordNotFound") }
    bucket = "brand_assets"
    folder = `brand/${input.companyId}`
  }

  const limit = await checkStorageLimit(active.tenantId, input.sizeBytes)
  if (!limit.ok) return { error: limit.message ?? t("planLimitReached") }

  const path = storageObjectPath(active.tenantId, folder, input.fileName)
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUploadUrl(path)

  if (error || !data) {
    logger.error("storage.signed_upload_failed", {
      bucket,
      error: error?.message ?? "sem token",
    })
    return { error: t("storage.prepareUploadFailed") }
  }

  return { bucket, path, token: data.token }
}
