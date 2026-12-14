import { useLocale, useTranslations } from "next-intl"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SeoScoreBadge } from "@/components/app/seo-bits"
import type { PageSpeedResult } from "@/server/seo/pagespeed"

type Metric = { key: "lcp" | "cls" | "inp" | "ttfb"; value: string }

function useMetricFormat() {
  const locale = useLocale()
  const seconds = new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "second",
    maximumFractionDigits: 1,
  })
  const ms = new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "millisecond",
    maximumFractionDigits: 0,
  })
  const cls = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  return {
    seconds: (v: number | null) =>
      v === null ? "—" : seconds.format(v / 1000),
    ms: (v: number | null) => (v === null ? "—" : ms.format(v)),
    cls: (v: number | null) => (v === null ? "—" : cls.format(v)),
  }
}

function MetricList({ metrics }: { metrics: Metric[] }) {
  const t = useTranslations("supportSeo.seo.speed")
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
      {metrics.map((metric) => (
        <div key={metric.key} className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{t(metric.key)}</dt>
          <dd className="font-medium tabular-nums">{metric.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function PageSpeedPanel({ results }: { results: PageSpeedResult[] }) {
  const t = useTranslations("supportSeo.seo.speed")
  const format = useMetricFormat()

  if (results.length === 0) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-8 text-center text-sm">
          {t("empty")}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {results.map((result) => (
        <Card key={result.url}>
          <CardHeader>
            <CardTitle className="truncate text-sm" title={result.url}>
              {result.url}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {result.error ? (
              <p className="text-destructive text-sm">
                {t(`error.${result.error}`)}
              </p>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <SeoScoreBadge score={result.performanceScore} />
                  <span className="text-muted-foreground text-sm">
                    {t("score")}
                  </span>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("lab")}</p>
                  <MetricList
                    metrics={[
                      { key: "lcp", value: format.seconds(result.lab.lcpMs) },
                      { key: "cls", value: format.cls(result.lab.cls) },
                      { key: "ttfb", value: format.ms(result.lab.ttfbMs) },
                    ]}
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("field")}</p>
                  {result.field ? (
                    <MetricList
                      metrics={[
                        {
                          key: "lcp",
                          value: format.seconds(result.field.lcpMs),
                        },
                        { key: "cls", value: format.cls(result.field.cls) },
                        { key: "inp", value: format.ms(result.field.inpMs) },
                        { key: "ttfb", value: format.ms(result.field.ttfbMs) },
                      ]}
                    />
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {t("noField")}
                    </p>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
