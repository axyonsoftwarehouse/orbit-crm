import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import { describe, expect, it, vi } from "vitest"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"
import {
  brandKitSchema,
  formatBrandKitForPrompt,
} from "@/lib/validations/brand-kit"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock("@/server/actions/brand-kit", () => ({
  saveBrandKitAction: vi.fn(),
  registerBrandAssetAction: vi.fn(),
  toggleBrandAssetReferenceAction: vi.fn(),
  deleteBrandAssetAction: vi.fn(),
}))

import { BrandKitSection } from "@/app/app/clientes/[id]/brand-kit-section"

describe("Kit de Marca e Biblioteca de Referências", () => {
  it("valida brandKitSchema e formata contexto para IA respeitando enforce_brand", () => {
    const parsed = brandKitSchema.safeParse({
      company_id: "11111111-1111-4111-8111-111111111111",
      enforce_brand: true,
      primary_color: "#0062FF",
      secondary_color: "",
      accent_color: "#3DD598",
      tone_of_voice: "Claro e acolhedor",
      visual_style: "Minimalista",
      audience: "PMEs",
      guidelines: "Evitar gírias",
    })
    expect(parsed.success).toBe(true)

    const prompt = formatBrandKitForPrompt(
      {
        enforce_brand: true,
        primary_color: "#0062FF",
        secondary_color: null,
        accent_color: "#3DD598",
        tone_of_voice: "Claro e acolhedor",
        visual_style: "Minimalista",
        audience: "PMEs",
        guidelines: "Evitar gírias",
      },
      [
        {
          kind: "image",
          title: "Capa padrão",
          note: "Luz natural",
          is_reference: true,
        },
        {
          kind: "video",
          title: "Rascunho antigo",
          note: null,
          is_reference: false,
        },
      ],
    )
    expect(prompt).toContain("#0062FF, #3DD598")
    expect(prompt).toContain("Claro e acolhedor")
    expect(prompt).toContain("Capa padrão (Luz natural)")
    expect(prompt).not.toContain("Rascunho antigo")

    // Quando enforce_brand está desligado (ou override=false), não injeta restrições
    expect(
      formatBrandKitForPrompt(
        {
          enforce_brand: false,
          primary_color: "#0062FF",
          secondary_color: null,
          accent_color: null,
          tone_of_voice: "Formal",
          visual_style: null,
          audience: null,
          guidelines: null,
        },
        [],
      ),
    ).toBeNull()
  })

  it("renderiza BrandKitSection traduzido em de-DE e en", () => {
    const { unmount } = render(
      <NextIntlClientProvider locale="de-DE" messages={deDE}>
        <BrandKitSection companyId="c-1" kit={null} assets={[]} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Marken-Kit")).toBeInTheDocument()
    expect(
      screen.getByText("Medien- und Referenzbibliothek"),
    ).toBeInTheDocument()
    unmount()

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <BrandKitSection
          companyId="c-1"
          kit={null}
          assets={[
            {
              id: "a-1",
              company_id: "c-1",
              kind: "video",
              title: "Launch teaser",
              note: "Vertical 9:16",
              storage_path: "t/brand/c-1/teaser.mp4",
              file_name: "teaser.mp4",
              mime_type: "video/mp4",
              size_bytes: 1024,
              is_reference: true,
              created_at: "2026-12-06T00:00:00Z",
              signedUrl: null,
            },
          ]}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Brand Kit")).toBeInTheDocument()
    expect(screen.getByText("Launch teaser")).toBeInTheDocument()
    expect(screen.getByText("Reference")).toBeInTheDocument()
  })
})
