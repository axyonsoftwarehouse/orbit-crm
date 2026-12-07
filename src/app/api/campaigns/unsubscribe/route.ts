import { NextResponse } from "next/server"
import { logger } from "@/lib/logger"
import { verifyUnsubscribeToken } from "@/lib/campaigns"
import { createAdminClient } from "@/lib/supabase/admin"

function htmlResponse(title: string, message: string, status = 200) {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; max-width: 440px; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
    h1 { font-size: 20px; margin: 0 0 12px; }
    p { font-size: 14px; color: #475569; margin: 0; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`
  return new NextResponse(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  })
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const token = url.searchParams.get("t") ?? ""
  const verified = verifyUnsubscribeToken(token)

  if (!verified) {
    return htmlResponse(
      "Link inválido",
      "Este link de descadastro não é válido ou expirou.",
      400,
    )
  }

  const admin = createAdminClient()
  const { error } = await admin.from("email_unsubscribes").upsert(
    {
      tenant_id: verified.tenantId,
      email: verified.email,
      unsubscribed_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id,email" },
  )

  if (error) {
    logger.error("campaigns.unsubscribe_failed", { error: error.message })
    return htmlResponse(
      "Não foi possível concluir",
      "Seu descadastro ainda não foi registrado. Abra o link novamente em alguns minutos.",
      500,
    )
  }

  return htmlResponse(
    "Descadastro confirmado",
    "Seu e-mail foi removido da lista e você não receberá novas campanhas deste remetente.",
    200,
  )
}
