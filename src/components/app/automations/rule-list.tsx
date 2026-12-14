export type RuleView = {
  id: string
  name: string
  canonical: string
  status: "active" | "paused"
  mode: "suggest" | "act"
  dailyLimit: number
}

export type RuleListTexts = {
  empty: string
  daily: string
  paused: string
  suggesting: string
  acting: string
}

export function RuleList({
  rules,
  texts,
  actions,
}: {
  rules: RuleView[]
  texts: RuleListTexts
  actions?: (rule: RuleView) => React.ReactNode
}) {
  if (rules.length === 0) {
    return <p className="text-muted-foreground text-sm">{texts.empty}</p>
  }

  return (
    <ul className="space-y-3">
      {rules.map((rule) => (
        <li
          key={rule.id}
          className="bg-card rounded-lg border p-4"
          data-rule-id={rule.id}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-medium">{rule.name}</h2>
            <span className="text-muted-foreground text-xs">
              {rule.status === "paused" ? texts.paused : null}{" "}
              {rule.mode === "act" ? texts.acting : texts.suggesting}{" "}
              {texts.daily.replace("{limit}", String(rule.dailyLimit))}
            </span>
          </div>
          <p className="text-muted-foreground mt-1 text-sm">{rule.canonical}</p>
          {actions ? actions(rule) : null}
        </li>
      ))}
    </ul>
  )
}
