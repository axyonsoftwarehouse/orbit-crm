import type { SimulationResult } from "@/server/automations/simulate"

export type SimulationPanelTexts = {
  scanned: string
  matched: string
  truncated: string
  days: string
  empty: string
}

export function SimulationPanel({
  result,
  texts,
}: {
  result: SimulationResult
  texts: SimulationPanelTexts
}) {
  return (
    <section className="space-y-2" data-testid="simulation-panel">
      <p className="text-sm">
        {texts.days.replace("{days}", String(result.days))} ·{" "}
        {texts.scanned.replace("{count}", String(result.scanned))} ·{" "}
        {texts.matched.replace("{count}", String(result.matched))}
      </p>
      {result.truncated ? (
        <p className="text-sm text-amber-600">{texts.truncated}</p>
      ) : null}
      {result.items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{texts.empty}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {result.items.map((item) => (
            <li key={`${item.entityType}:${item.entityId}`}>
              <a className="underline" href={item.url}>
                {item.title}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
