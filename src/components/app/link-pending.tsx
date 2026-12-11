"use client"

import { useLinkStatus } from "next/link"
import { Loader2 } from "lucide-react"

/**
 * Indicador de carregamento para usar dentro de um `<Link>` de aba. Trocar só o
 * `?tab=` não aciona o `loading.tsx`, então sem isto o clique parece não reagir.
 */
export function LinkPending() {
  const { pending } = useLinkStatus()
  return pending ? (
    <Loader2
      aria-hidden
      className="ml-1.5 inline size-3.5 shrink-0 animate-spin"
    />
  ) : null
}
