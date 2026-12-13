import { getTranslations } from "next-intl/server"
import { AlertTriangle, CheckCircle2, CircleDashed } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { PLAN_LIMIT_FIELDS } from "@/lib/constants"
import { formatDate, formatMoney } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"
import { getEnvHealth } from "@/server/platform/env-health"
import { CreateTenantForm } from "./create-tenant-form"
import { EditTenantDialog } from "./edit-tenant-dialog"
import { PlanFormDialog, type PlanRow } from "./plan-form-dialog"
import { SetPlanSelect } from "./set-plan-select"
import { DeletePlanButton, DeleteTenantButton } from "./admin-buttons"

type Tenant = {
  id: string
  name: string
  slug: string
  status: string
  plan_id: string | null
  created_at: string
  email_from_name: string | null
  email_from_address: string | null
}

function limitsSummary(limits: Record<string, number | null> | null) {
  if (!limits) return "—"
  return PLAN_LIMIT_FIELDS.map(({ key, label }) => {
    const value = limits[key]
    return `${label}: ${value === null || value === undefined ? "∞" : value}`
  }).join(" · ")
}

export default async function PlatformPage() {
  const supabase = await createClient()
  const [{ data: tenantsData }, { data: plansData }, tHealth] =
    await Promise.all([
      supabase
        .from("tenants")
        .select(
          "id, name, slug, status, plan_id, created_at, email_from_name, email_from_address",
        )
        .order("created_at", { ascending: false }),
      supabase.from("plans").select("*").order("price", { ascending: true }),
      getTranslations("platform.health"),
    ])

  const envChecks = getEnvHealth()
  const requiredChecks = envChecks.filter((c) => c.required)
  const requiredOk = requiredChecks.filter((c) => c.ok).length
  const optionalChecks = envChecks.filter((c) => !c.required)
  const optionalOk = optionalChecks.filter((c) => c.ok).length

  const tenants = (tenantsData ?? []) as Tenant[]
  const plans = (plansData ?? []) as PlanRow[]
  const planOptions = plans.map((plan) => ({ id: plan.id, name: plan.name }))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Empresas</h1>
        <p className="text-muted-foreground text-sm">
          Crie e gerencie as empresas (tenants) e os planos da plataforma.
        </p>
      </div>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">{tHealth("title")}</CardTitle>
            <p className="text-muted-foreground text-xs">
              {tHealth("subtitle")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant={
                requiredOk === requiredChecks.length
                  ? "secondary"
                  : "destructive"
              }
            >
              {tHealth("requiredSummary", {
                ok: requiredOk,
                total: requiredChecks.length,
              })}
            </Badge>
            <Badge variant="outline">
              {tHealth("optionalSummary", {
                ok: optionalOk,
                total: optionalChecks.length,
              })}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {envChecks.map((check) => (
              <div
                key={check.key}
                className="flex items-start gap-2.5 rounded-lg border px-3 py-2"
              >
                {check.ok ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                ) : check.required ? (
                  <AlertTriangle className="text-destructive mt-0.5 size-4 shrink-0" />
                ) : (
                  <CircleDashed className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    <span>{tHealth(`items.${check.key}.label`)}</span>
                    <span className="text-muted-foreground text-[11px] font-normal">
                      {check.ok
                        ? tHealth("statusOk")
                        : check.required
                          ? tHealth("statusMissing")
                          : tHealth("statusInactive")}
                    </span>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {tHealth(`items.${check.key}.hint`)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nova empresa</CardTitle>
        </CardHeader>
        <CardContent>
          <CreateTenantForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle className="text-base">Planos</CardTitle>
          <PlanFormDialog label="Novo plano" />
        </CardHeader>
        <CardContent className="space-y-2">
          {plans.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nenhum plano cadastrado.
            </p>
          ) : (
            plans.map((plan) => (
              <div
                key={plan.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-heading text-sm font-semibold">
                      {plan.name}
                    </span>
                    {plan.most_popular ? (
                      <Badge variant="secondary">Mais popular</Badge>
                    ) : null}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {limitsSummary(plan.limits)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium">
                    {formatMoney(Number(plan.price))}
                    <span className="text-muted-foreground">
                      /{plan.interval === "yearly" ? "ano" : "mês"}
                    </span>
                  </span>
                  <PlanFormDialog plan={plan} label="Editar" />
                  <DeletePlanButton id={plan.id} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Empresas cadastradas</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead>Plano</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Criada em</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {tenants.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="text-muted-foreground text-center text-sm"
                  >
                    Nenhuma empresa cadastrada ainda.
                  </TableCell>
                </TableRow>
              ) : (
                tenants.map((tenant) => (
                  <TableRow key={tenant.id}>
                    <TableCell className="font-medium">{tenant.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {tenant.slug}
                    </TableCell>
                    <TableCell className="w-48">
                      <SetPlanSelect
                        tenantId={tenant.id}
                        planId={tenant.plan_id}
                        plans={planOptions}
                      />
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          tenant.status === "active" ? "default" : "secondary"
                        }
                      >
                        {tenant.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(tenant.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <EditTenantDialog tenant={tenant} />
                        <DeleteTenantButton id={tenant.id} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
