"use server"

import { dbError } from "@/lib/db-error"

import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import { getActionI18n } from "@/lib/i18n/server-action"
import { isManager } from "@/server/permissions"
import { revalidateEntity } from "@/lib/revalidate"
import { verifyUploadedFile } from "@/server/storage-quota"
import { attachmentEntityTable, attachmentFolder } from "@/lib/storage-paths"

export type RegisterAttachmentInput = {
  entityType: string
  entityId: string
  storagePath: string
  fileName: string
  mimeType: string | null
  sizeBytes: number
}

export async function registerAttachmentAction(
  input: RegisterAttachmentInput,
): Promise<{ error?: string }> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  if (!attachmentEntityTable(input.entityType)) {
    return { error: t("invalidEntity") }
  }
  if (
    !input.storagePath.startsWith(
      attachmentFolder(active.tenantId, input.entityType, input.entityId),
    )
  ) {
    return { error: t("invalidFilePath") }
  }

  const user = await getUser()
  const supabase = await createClient()

  const verified = await verifyUploadedFile(supabase, {
    bucket: "attachments",
    table: "attachments",
    path: input.storagePath,
    tenantId: active.tenantId,
  })
  if ("error" in verified) return { error: verified.error }

  const { error } = await supabase.from("attachments").insert({
    tenant_id: active.tenantId,
    entity_type: input.entityType,
    entity_id: input.entityId,
    storage_path: input.storagePath,
    file_name: input.fileName,
    mime_type: input.mimeType,
    size_bytes: verified.size,
    uploaded_by: user?.id ?? null,
  })

  if (error) return dbError("attachments", error, t("operationFailed"))

  revalidateEntity(input.entityType, input.entityId)
  return {}
}

export async function deleteAttachmentAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const path = String(formData.get("storage_path") ?? "")
  const entityType = String(formData.get("entity_type") ?? "")
  const entityId = String(formData.get("entity_id") ?? "")
  if (!id) return

  const supabase = await createClient()
  const user = await getUser()

  const { data: attachment } = await supabase
    .from("attachments")
    .select("uploaded_by")
    .eq("id", id)
    .eq("tenant_id", active.tenantId)
    .maybeSingle()

  if (!isManager(active.role) && attachment?.uploaded_by !== user?.id) return

  if (path) {
    await supabase.storage.from("attachments").remove([path])
  }
  await supabase
    .from("attachments")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidateEntity(entityType, entityId)
}
