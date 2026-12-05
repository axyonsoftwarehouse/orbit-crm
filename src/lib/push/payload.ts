import { isInternalHref } from "@/lib/safe-href"

const MAX_BODY = 120

/** Só `/app/...` válido (mesmas regras do SafeText); o resto vira `/app`. */
export function safePushUrl(url: string | null | undefined): string {
  return url && isInternalHref(url) ? url : "/app"
}

export function buildPushPayload(n: {
  id: string
  title: string
  body: string | null
  url: string | null
}): { title: string; body: string; url: string; tag: string } {
  const body = n.body ?? ""
  return {
    title: n.title,
    body: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY - 1)}…` : body,
    url: safePushUrl(n.url),
    tag: n.id,
  }
}
