/** Só caminhos internos do app; nada de `..`, barras duplas ou outros esquemas. */
export function isInternalHref(href: string): boolean {
  return (
    href.startsWith("/app/") &&
    !href.includes("..") &&
    !href.includes("\\") &&
    !href.includes("//") &&
    !href.includes("%")
  )
}
