"use client"

import { useActionState, useMemo, useState } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowLeft, CheckSquare, Eye, Square, Users } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { renderCampaignText } from "@/lib/campaign-text"
import { CAMPAIGN_MAX_RECIPIENTS } from "@/lib/validations/campaigns"
import {
  createCampaignAction,
  type CampaignFormState,
} from "@/server/actions/campaigns"
import type { LeadForCampaign } from "@/server/queries/campaigns"

type Props = {
  leads: LeadForCampaign[]
  statuses: { id: string; name: string }[]
}

export function CampaignComposer({ leads, statuses }: Props) {
  const t = useTranslations("campaigns")
  const [state, action, pending] = useActionState<
    CampaignFormState | undefined,
    FormData
  >(createCampaignAction, undefined)

  const [name, setName] = useState("")
  const [subject, setSubject] = useState("")
  const [body, setBody] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [selected, setSelected] = useState<string[]>([])

  const filteredLeads = useMemo(() => {
    if (statusFilter === "all") return leads
    return leads.filter((l) => l.status_id === statusFilter)
  }, [leads, statusFilter])

  const selectableFiltered = useMemo(
    () => filteredLeads.filter((l) => !l.unsubscribed),
    [filteredLeads],
  )

  const selectedSet = useMemo(() => new Set(selected), [selected])

  function toggleLead(id: string) {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id)
      if (prev.length >= CAMPAIGN_MAX_RECIPIENTS) return prev
      return [...prev, id]
    })
  }

  function selectAllFiltered() {
    const next = new Set(selected)
    for (const lead of selectableFiltered) {
      if (next.size >= CAMPAIGN_MAX_RECIPIENTS) break
      next.add(lead.id)
    }
    setSelected([...next])
  }

  function clearSelection() {
    setSelected([])
  }

  function insertPlaceholder(token: string) {
    setBody((prev) => (prev ? `${prev} ${token}` : token))
  }

  const previewLead = leads.find((l) => selectedSet.has(l.id)) ??
    leads[0] ?? {
      name: "Maria Silva",
      company: "Padaria Central",
    }

  const previewSubject = renderCampaignText(
    subject || t("previewSubjectFallback"),
    {
      nome: previewLead.name,
      empresa: previewLead.company,
    },
  )
  const previewBody = renderCampaignText(body || t("previewBodyFallback"), {
    nome: previewLead.name,
    empresa: previewLead.company,
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/app/campanhas"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="mr-1.5 size-4" />
          {t("back")}
        </Link>
      </div>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("newTitle")}
        </h1>
        <p className="text-muted-foreground text-sm">{t("newSubtitle")}</p>
      </div>

      <form action={action} className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("stepMessage")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="campaign-name">{t("fields.name")}</Label>
                <Input
                  id="campaign-name"
                  name="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("placeholders.name")}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="campaign-subject">{t("fields.subject")}</Label>
                <Input
                  id="campaign-subject"
                  name="subject"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={t("placeholders.subject")}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="campaign-body">{t("fields.body")}</Label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground text-xs">
                      {t("insertVar")}:
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => insertPlaceholder("{{nome}}")}
                    >
                      {"{{nome}}"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => insertPlaceholder("{{empresa}}")}
                    >
                      {"{{empresa}}"}
                    </Button>
                  </div>
                </div>
                <Textarea
                  id="campaign-body"
                  name="body"
                  required
                  rows={8}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={t("placeholders.body")}
                />
                <p className="text-muted-foreground text-xs">{t("lgpdNote")}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="size-4" />
                {t("stepRecipients", {
                  count: selected.length,
                  max: CAMPAIGN_MAX_RECIPIENTS,
                })}
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={t("filterStage")}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="border-input bg-background h-8 rounded-md border px-2 text-xs"
                >
                  <option value="all">{t("allStages")}</option>
                  {statuses.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={selectAllFiltered}
                  disabled={selectableFiltered.length === 0}
                >
                  {t("selectAll")}
                </Button>
                {selected.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={clearSelection}
                  >
                    {t("clearSelection")}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {filteredLeads.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  {t("noLeadsWithEmail")}
                </p>
              ) : (
                <div className="max-h-80 divide-y overflow-y-auto rounded-md border">
                  {filteredLeads.map((lead) => {
                    const checked = selectedSet.has(lead.id)
                    return (
                      <label
                        key={lead.id}
                        className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-sm ${
                          lead.unsubscribed
                            ? "bg-muted/40 opacity-60"
                            : "hover:bg-muted/30"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            name="lead_ids"
                            value={lead.id}
                            checked={checked}
                            disabled={lead.unsubscribed}
                            onChange={() => toggleLead(lead.id)}
                            className="sr-only"
                          />
                          {checked ? (
                            <CheckSquare className="text-primary size-4 shrink-0" />
                          ) : (
                            <Square className="text-muted-foreground size-4 shrink-0" />
                          )}
                          <span className="min-w-0 truncate">
                            <span className="font-medium">{lead.name}</span>
                            {lead.company && (
                              <span className="text-muted-foreground">
                                {" "}
                                · {lead.company}
                              </span>
                            )}
                            <span className="text-muted-foreground block truncate text-xs">
                              {lead.email}
                            </span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {lead.status_name && (
                            <Badge variant="outline" className="text-xs">
                              {lead.status_name}
                            </Badge>
                          )}
                          {lead.unsubscribed && (
                            <Badge variant="secondary" className="text-xs">
                              {t("unsubscribedBadge")}
                            </Badge>
                          )}
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {state?.error && (
            <p role="alert" className="text-destructive text-sm">
              {state.error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3">
            <Link
              href="/app/campanhas"
              className={buttonVariants({ variant: "outline" })}
            >
              {t("cancel")}
            </Link>
            <Button type="submit" disabled={pending || selected.length === 0}>
              {pending ? t("saving") : t("saveDraft")}
            </Button>
          </div>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Eye className="size-4" />
                {t("livePreview")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="rounded-md border p-3">
                <p className="text-muted-foreground text-xs">
                  {t("previewSubjectLabel")}
                </p>
                <p className="font-medium">{previewSubject}</p>
              </div>
              <div className="rounded-md border p-3">
                <p className="leading-relaxed whitespace-pre-wrap">
                  {previewBody}
                </p>
                <p className="text-muted-foreground mt-4 border-t pt-2 text-xs underline">
                  {t("previewUnsubscribe")}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  )
}
