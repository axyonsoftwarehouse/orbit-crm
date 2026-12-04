import Link from "next/link"

/** Link markdown ou negrito; o que vier primeiro no texto ganha. */
const INLINE_PATTERN =
  /\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n](?:[^\n]*?[^*\n])?)\*\*/g
const BULLET_PATTERN = /^\s*[-*]\s+(.*)$/
const NUMBERED_PATTERN = /^\s*(\d+)\.\s+(.*)$/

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

/** Links `/app/...` e negrito, só com elementos React (nunca HTML). */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const [whole, label, href, bold] = match
    const start = match.index
    const key = `${keyPrefix}-${start}`
    if (bold !== undefined) {
      if (start > last) nodes.push(text.slice(last, start))
      nodes.push(<strong key={key}>{renderInline(bold, key)}</strong>)
    } else {
      if (!isInternalHref(href)) continue
      if (start > last) nodes.push(text.slice(last, start))
      nodes.push(
        <Link key={key} href={href} className="text-primary underline">
          {renderInline(label, key)}
        </Link>,
      )
    }
    last = start + whole.length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

type Item = { text: string; value?: number }

type Block =
  { kind: "text"; lines: string[] } | { kind: "ul" | "ol"; items: Item[] }

function toBlocks(text: string): Block[] {
  const blocks: Block[] = []
  for (const line of text.split("\n")) {
    const bullet = BULLET_PATTERN.exec(line)
    const numbered = bullet ? null : NUMBERED_PATTERN.exec(line)
    // O número do texto é mantido ("5. Dezember" não pode virar "1.").
    const item: Item | null = bullet
      ? { text: bullet[1] }
      : numbered
        ? { text: numbered[2], value: Number(numbered[1]) }
        : null
    const kind = bullet ? "ul" : numbered ? "ol" : "text"
    const current = blocks[blocks.length - 1]
    if (kind === "text") {
      if (current?.kind === "text") current.lines.push(line)
      else blocks.push({ kind: "text", lines: [line] })
    } else if (current?.kind === kind) {
      current.items.push(item!)
    } else {
      blocks.push({ kind, items: [item!] })
    }
  }
  return blocks
}

/**
 * Texto do modelo: quebras de linha preservadas, negrito (`**x**`), listas
 * simples (`- `, `* `, `1. `) e links markdown clicáveis apenas para
 * `/app/...`. Todo o resto continua texto puro (sem HTML).
 */
export function SafeText({
  text,
  className,
}: {
  text: string
  className?: string
}) {
  return (
    <div className={`space-y-2 ${className ?? ""}`}>
      {toBlocks(text).map((block, index) => {
        if (block.kind === "text") {
          return (
            <p key={index} className="whitespace-pre-wrap">
              {renderInline(block.lines.join("\n"), `b${index}`)}
            </p>
          )
        }
        const Tag = block.kind
        return (
          <Tag
            key={index}
            className={`${block.kind === "ul" ? "list-disc" : "list-decimal"} space-y-1 pl-6`}
          >
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex} value={item.value}>
                {renderInline(item.text, `b${index}-${itemIndex}`)}
              </li>
            ))}
          </Tag>
        )
      })}
    </div>
  )
}
