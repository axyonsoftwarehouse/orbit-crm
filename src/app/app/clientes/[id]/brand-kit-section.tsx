"use client"

import { useActionState, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import {
  Film,
  Image as ImageIcon,
  Palette,
  Star,
  Trash2,
  Upload,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { UserFacingError, userMessage } from "@/lib/errors"
import { uploadWithSignedUrl } from "@/lib/upload-client"
import {
  deleteBrandAssetAction,
  registerBrandAssetAction,
  saveBrandKitAction,
  toggleBrandAssetReferenceAction,
  type BrandKitState,
} from "@/server/actions/brand-kit"
import type {
  CompanyBrandAsset,
  CompanyBrandKit,
} from "@/server/queries/brand-kit"

function validHex(value: string | null | undefined, fallback: string) {
  return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback
}

export function BrandKitSection({
  companyId,
  kit,
  assets,
}: {
  companyId: string
  kit: CompanyBrandKit | null
  assets: CompanyBrandAsset[]
}) {
  const t = useTranslations("clients.brandKit")
  const tc = useTranslations("common")
  const router = useRouter()

  const [primary, setPrimary] = useState(
    validHex(kit?.primary_color, "#0062FF"),
  )
  const [secondary, setSecondary] = useState(
    validHex(kit?.secondary_color, "#171725"),
  )
  const [accent, setAccent] = useState(validHex(kit?.accent_color, "#3DD598"))

  const [state, formAction, isPending] = useActionState<
    BrandKitState,
    FormData
  >(saveBrandKitAction, undefined)

  const [assetTitle, setAssetTitle] = useState("")
  const [assetNote, setAssetNote] = useState("")
  const [isReference, setIsReference] = useState(true)
  const [isUploading, setIsUploading] = useState(false)

  useEffect(() => {
    if (state?.success) toast.success(state.success)
    else if (state?.error) toast.error(state.error)
  }, [state])

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return

    setIsUploading(true)
    try {
      const path = await uploadWithSignedUrl(
        { kind: "brand_asset", companyId },
        file,
      )
      const result = await registerBrandAssetAction({
        companyId,
        storagePath: path,
        fileName: file.name,
        mimeType: file.type,
        title: assetTitle || undefined,
        note: assetNote || undefined,
        isReference,
      })
      if (result.error) throw new UserFacingError(result.error)

      toast.success(t("assets.uploaded"))
      setAssetTitle("")
      setAssetNote("")
      router.refresh()
    } catch (error) {
      toast.error(userMessage(error, t("assets.uploadFailed")))
    } finally {
      setIsUploading(false)
      event.target.value = ""
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Palette className="text-primary size-4" />
            {t("title")}
          </CardTitle>
          <p className="text-muted-foreground text-xs">{t("subtitle")}</p>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="space-y-5">
            <input type="hidden" name="company_id" value={companyId} />

            <label className="bg-muted/40 flex cursor-pointer items-start gap-3 rounded-xl border p-3.5">
              <input
                type="checkbox"
                name="enforce_brand"
                defaultChecked={kit?.enforce_brand ?? true}
                className="mt-0.5 size-4 rounded"
              />
              <span className="space-y-0.5 text-sm">
                <span className="block font-medium">{t("enforceLabel")}</span>
                <span className="text-muted-foreground block text-xs">
                  {t("enforceHint")}
                </span>
              </span>
            </label>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="bk-primary">{t("primaryColor")}</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="bk-primary"
                    type="color"
                    name="primary_color"
                    value={primary}
                    onChange={(e) => setPrimary(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded-md border bg-transparent"
                  />
                  <span className="text-muted-foreground font-mono text-xs">
                    {primary}
                  </span>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bk-secondary">{t("secondaryColor")}</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="bk-secondary"
                    type="color"
                    name="secondary_color"
                    value={secondary}
                    onChange={(e) => setSecondary(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded-md border bg-transparent"
                  />
                  <span className="text-muted-foreground font-mono text-xs">
                    {secondary}
                  </span>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bk-accent">{t("accentColor")}</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="bk-accent"
                    type="color"
                    name="accent_color"
                    value={accent}
                    onChange={(e) => setAccent(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded-md border bg-transparent"
                  />
                  <span className="text-muted-foreground font-mono text-xs">
                    {accent}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bk-tone">{t("toneOfVoice")}</Label>
                <Input
                  id="bk-tone"
                  name="tone_of_voice"
                  defaultValue={kit?.tone_of_voice ?? ""}
                  placeholder={t("tonePlaceholder")}
                  maxLength={300}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bk-audience">{t("audience")}</Label>
                <Input
                  id="bk-audience"
                  name="audience"
                  defaultValue={kit?.audience ?? ""}
                  placeholder={t("audiencePlaceholder")}
                  maxLength={300}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bk-style">{t("visualStyle")}</Label>
              <Input
                id="bk-style"
                name="visual_style"
                defaultValue={kit?.visual_style ?? ""}
                placeholder={t("stylePlaceholder")}
                maxLength={400}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bk-guidelines">{t("guidelines")}</Label>
              <Textarea
                id="bk-guidelines"
                name="guidelines"
                rows={3}
                defaultValue={kit?.guidelines ?? ""}
                placeholder={t("guidelinesPlaceholder")}
                maxLength={2000}
              />
            </div>

            <Button type="submit" disabled={isPending}>
              {isPending ? tc("saving") : tc("save")}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ImageIcon className="text-primary size-4" />
            {t("assets.title")}
          </CardTitle>
          <p className="text-muted-foreground text-xs">
            {t("assets.subtitle")}
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="bg-muted/30 grid gap-3 rounded-xl border p-4 md:grid-cols-12">
            <div className="space-y-1 md:col-span-4">
              <Label htmlFor="bk-asset-title" className="text-xs">
                {t("assets.nameLabel")}
              </Label>
              <Input
                id="bk-asset-title"
                value={assetTitle}
                onChange={(e) => setAssetTitle(e.target.value)}
                placeholder={t("assets.namePlaceholder")}
                maxLength={120}
              />
            </div>
            <div className="space-y-1 md:col-span-5">
              <Label htmlFor="bk-asset-note" className="text-xs">
                {t("assets.noteLabel")}
              </Label>
              <Input
                id="bk-asset-note"
                value={assetNote}
                onChange={(e) => setAssetNote(e.target.value)}
                placeholder={t("assets.notePlaceholder")}
                maxLength={300}
              />
            </div>
            <div className="flex flex-col justify-end gap-2 md:col-span-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={isReference}
                  onChange={(e) => setIsReference(e.target.checked)}
                  className="size-3.5 rounded"
                />
                {t("assets.markAsReference")}
              </label>
              <label className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md px-3 text-xs font-medium">
                <Upload className="size-3.5" />
                {isUploading ? t("assets.uploading") : t("assets.uploadButton")}
                <input
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  disabled={isUploading}
                  onChange={handleUpload}
                />
              </label>
            </div>
          </div>

          {assets.length === 0 ? (
            <div className="text-muted-foreground rounded-xl border border-dashed p-10 text-center text-sm">
              {t("assets.empty")}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {assets.map((asset) => (
                <div
                  key={asset.id}
                  className="bg-card flex flex-col overflow-hidden rounded-xl border"
                >
                  <div className="bg-muted relative aspect-video w-full overflow-hidden">
                    {asset.signedUrl ? (
                      asset.kind === "video" ? (
                        <video
                          src={asset.signedUrl}
                          controls
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={asset.signedUrl}
                          alt={asset.title}
                          className="h-full w-full object-cover"
                        />
                      )
                    ) : (
                      <div className="text-muted-foreground flex h-full items-center justify-center">
                        {asset.kind === "video" ? (
                          <Film className="size-8" />
                        ) : (
                          <ImageIcon className="size-8" />
                        )}
                      </div>
                    )}
                    <div className="absolute top-2 left-2 flex gap-1">
                      <Badge variant="secondary" className="text-[10px]">
                        {asset.kind === "video"
                          ? t("assets.kindVideo")
                          : t("assets.kindImage")}
                      </Badge>
                      {asset.is_reference ? (
                        <Badge className="gap-1 text-[10px]">
                          <Star className="size-2.5 fill-current" />
                          {t("assets.referenceBadge")}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-medium">
                        {asset.title}
                      </p>
                      {asset.note ? (
                        <p className="text-muted-foreground line-clamp-2 text-xs">
                          {asset.note}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <form action={toggleBrandAssetReferenceAction}>
                        <input type="hidden" name="id" value={asset.id} />
                        <input
                          type="hidden"
                          name="company_id"
                          value={companyId}
                        />
                        <input
                          type="hidden"
                          name="is_reference"
                          value={asset.is_reference ? "0" : "1"}
                        />
                        <Button
                          type="submit"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                        >
                          {asset.is_reference
                            ? t("assets.unmarkReference")
                            : t("assets.markReference")}
                        </Button>
                      </form>
                      <form action={deleteBrandAssetAction}>
                        <input type="hidden" name="id" value={asset.id} />
                        <input
                          type="hidden"
                          name="company_id"
                          value={companyId}
                        />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive size-7"
                          aria-label={tc("delete")}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </form>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
