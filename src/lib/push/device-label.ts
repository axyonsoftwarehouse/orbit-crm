/** Rótulo curto do aparelho a partir do user agent, ex.: "Chrome · Windows". */
export function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return "Navegador"

  let browser: string | null = null
  if (/Edg(e|A|iOS)?\//.test(userAgent)) browser = "Edge"
  else if (/OPR\/|Opera/.test(userAgent)) browser = "Opera"
  else if (/Firefox\/|FxiOS\//.test(userAgent)) browser = "Firefox"
  else if (/Chrome\/|CriOS\//.test(userAgent)) browser = "Chrome"
  else if (/Safari\//.test(userAgent)) browser = "Safari"

  let system: string | null = null
  if (/iPhone/.test(userAgent)) system = "iPhone"
  else if (/iPad/.test(userAgent)) system = "iPad"
  else if (/Android/.test(userAgent)) system = "Android"
  else if (/Windows/.test(userAgent)) system = "Windows"
  else if (/Mac OS X|Macintosh/.test(userAgent)) system = "Mac"
  else if (/Linux|X11/.test(userAgent)) system = "Linux"

  if (browser && system) return `${browser} · ${system}`
  return browser ?? system ?? "Navegador"
}
