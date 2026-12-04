import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { authenticateIntegration } from "@/server/integrations/api-auth"
import {
  createResource,
  listResource,
  READ_RESOURCES,
  WRITE_RESOURCES,
} from "@/server/integrations/api-resources"

export const dynamic = "force-dynamic"

/**
 * API de integração por token de tenant (`Authorization: Bearer orb_...`).
 * GET  /api/integrations/v1/{leads|tickets|tasks|projects}  — escopo `read`
 * POST /api/integrations/v1/{leads|tasks}                   — escopo `write`
 */

type Context = { params: Promise<{ resource: string }> }

function isOneOf<T extends string>(
  list: readonly T[],
  value: string,
): value is T {
  return (list as readonly string[]).includes(value)
}

export async function GET(request: Request, context: Context) {
  const { resource } = await context.params
  if (!isOneOf(READ_RESOURCES, resource)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 })
  }

  const admin = createAdminClient()
  const auth = await authenticateIntegration(
    admin,
    request.headers.get("authorization"),
    "read",
  )
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const result = await listResource(
    admin,
    auth.tenantId,
    resource,
    new URL(request.url).searchParams,
  )
  return NextResponse.json(result.body, { status: result.status })
}

export async function POST(request: Request, context: Context) {
  const { resource } = await context.params
  if (!isOneOf(WRITE_RESOURCES, resource)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 })
  }

  const admin = createAdminClient()
  const auth = await authenticateIntegration(
    admin,
    request.headers.get("authorization"),
    "write",
  )
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 })
  }

  const result = await createResource(admin, auth.tenantId, resource, payload)
  return NextResponse.json(result.body, { status: result.status })
}
