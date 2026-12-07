export type CampaignVars = {
  nome: string
  empresa?: string | null
}

/**
 * Substitui `{{nome}}` e `{{empresa}}` (sem diferenciar maiúsculas/minúsculas)
 * no assunto ou no corpo de uma campanha de cold mail.
 */
export function renderCampaignText(
  template: string,
  vars: CampaignVars,
): string {
  const firstName = vars.nome.trim()
  const company = (vars.empresa ?? "").trim()
  return template
    .replace(/\{\{\s*(nome|name)\s*\}\}/gi, firstName)
    .replace(/\{\{\s*(empresa|company|firma)\s*\}\}/gi, company)
}
