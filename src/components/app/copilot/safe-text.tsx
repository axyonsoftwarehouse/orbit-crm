import Link from "next/link"

const LINK_PATTERN = /\[([^\]\n]+)\]\(([^)\s]+)\)/g

/** Só caminhos internos do app; nada de `..`, barras duplas ou outros esquemas. */
function isInternalHref(href: string): boolean {
  return (
    href.startsWith("/app/") &&
    !href.includes("..") &&
    !href.includes("\\") &&
    !href.includes("//") &&
    !href.includes("%")
  )
}

/**
 * Texto do modelo: quebras de linha preservadas e links markdown clicáveis
 * apenas para `/app/...`. Todo o resto continua texto puro (sem HTML).
 */
export function SafeText({
  text,
  className,
}: {
  text: string
  className?: string
}) {
  const nodes: React.ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(LINK_PATTERN)) {
    const [whole, label, href] = match
    const start = match.index
    if (!isInternalHref(href)) continue
    if (start > last) nodes.push(text.slice(last, start))
    nodes.push(
      <Link key={start} href={href} className="text-primary underline">
        {label}
      </Link>,
    )
    last = start + whole.length
  }
  if (last < text.length) nodes.push(text.slice(last))

  return <p className={`whitespace-pre-wrap ${className ?? ""}`}>{nodes}</p>
}
