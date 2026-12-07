import { getActiveMembership } from "@/lib/tenant"
import { listLeadsForCampaign } from "@/server/queries/campaigns"
import { CampaignComposer } from "./campaign-composer"

export default async function NewCampaignPage() {
  const active = await getActiveMembership()
  if (!active) return null

  const { leads, statuses } = await listLeadsForCampaign(active.tenantId)
  return <CampaignComposer leads={leads} statuses={statuses} />
}
