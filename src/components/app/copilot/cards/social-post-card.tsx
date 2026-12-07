"use client"

import { useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import type { ProposeSocialPostInput } from "@/lib/ai/copilot-schemas"
import { confirmSocialPostAction } from "@/server/actions/copilot-cards"
import {
  getSocialPostCardLabelsAction,
  type SocialPostCardLabels,
} from "@/server/actions/copilot-labels"
import { CardFrame, compact, type CardBaseProps } from "./card-frame"
import { AreaField } from "./field"

type SocialPostCardInput = Omit<
  Partial<ProposeSocialPostInput>,
  "target_ids"
> & {
  target_ids?: (string | undefined)[]
}

export function SocialPostCard({
  input,
  ...base
}: CardBaseProps & { input: SocialPostCardInput }) {
  const t = useTranslations("copilot.cards.socialPost")
  const [content, setContent] = useState(input.content ?? "")
  const [requiresApproval, setRequiresApproval] = useState(
    input.requires_approval ?? false,
  )
  const [attachAsset, setAttachAsset] = useState(Boolean(input.brand_asset_id))
  const [labels, setLabels] = useState<SocialPostCardLabels | undefined>()

  const isPending = base.state === "input-available"
  const targetIds = (input.target_ids ?? []).filter(
    (id): id is string => typeof id === "string",
  )
  const targetKey = targetIds.join(",")

  useEffect(() => {
    if (!isPending) return
    let cancelled = false
    getSocialPostCardLabelsAction({
      companyId: input.company_id,
      targetIds,
      brandAssetId: input.brand_asset_id,
    })
      .then((res) => !cancelled && setLabels(res))
      .catch(
        () =>
          !cancelled &&
          setLabels({ companyName: null, accountNames: [], assetName: null }),
      )
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending, input.company_id, targetKey, input.brand_asset_id])

  return (
    <CardFrame
      title={t("title")}
      base={base}
      confirm={confirmSocialPostAction}
      buildFields={() =>
        compact({
          company_id: input.company_id,
          content,
          target_ids: targetIds,
          requires_approval: requiresApproval,
          brand_asset_id: attachAsset ? input.brand_asset_id : undefined,
          follow_brand_kit: input.follow_brand_kit,
        })
      }
    >
      <div className="space-y-1 text-xs">
        <p>
          <span className="text-muted-foreground">{t("client")}:</span>{" "}
          <span className="font-medium">
            {labels === undefined ? "…" : (labels.companyName ?? "—")}
          </span>
        </p>
        <p>
          <span className="text-muted-foreground">{t("accounts")}:</span>{" "}
          <span className="font-medium">
            {labels === undefined
              ? "…"
              : labels.accountNames.length > 0
                ? labels.accountNames.join(", ")
                : String(input.target_ids?.length ?? 0)}
          </span>
        </p>
        {input.follow_brand_kit !== undefined && (
          <p className="text-muted-foreground">
            {input.follow_brand_kit ? t("brandFollowed") : t("brandFlexible")}
          </p>
        )}
      </div>

      <AreaField label={t("caption")} value={content} onChange={setContent} />

      {input.brand_asset_id && (
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={attachAsset}
            onChange={(e) => setAttachAsset(e.target.checked)}
            className="accent-primary size-4"
          />
          <span>
            {t("attachedAsset", {
              name:
                labels === undefined
                  ? "…"
                  : (labels.assetName ?? t("libraryMedia")),
            })}
          </span>
        </label>
      )}

      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={requiresApproval}
          onChange={(e) => setRequiresApproval(e.target.checked)}
          className="accent-primary size-4"
        />
        <span>{t("requiresApproval")}</span>
      </label>
    </CardFrame>
  )
}
