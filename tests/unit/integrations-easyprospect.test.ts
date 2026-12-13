import { describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock("@/server/rate-limit", () => ({
  isRateLimited: vi.fn(async () => false),
}))

import {
  buildSignatureHeader,
  verifySignature,
} from "@/lib/integrations/signature"
import {
  generateIntegrationToken,
  hashIntegrationToken,
  hasScope,
  parseBearerToken,
} from "@/lib/integrations/tokens"
import { easyProspectEventSchema } from "@/lib/integrations/easyprospect-events"
import {
  checkoutAbandonedNote,
  escapeLike,
  signupNote,
} from "@/server/integrations/easyprospect"
import { searchPattern } from "@/server/integrations/api-resources"
import { authenticateIntegration } from "@/server/integrations/api-auth"
import {
  receiveEasyProspectEvent,
  STALE_PROCESSING_MS,
} from "@/server/integrations/receive"

const SECRET = "segredo-de-teste"
const NOW = new Date("2026-12-03T12:00:00Z")
const NOW_S = Math.floor(NOW.getTime() / 1000)

type Call = {
  table: string
  op: string
  payload?: unknown
  filters: unknown[][]
}
type Result = {
  data?: unknown
  error?: { code?: string; message: string } | null
  count?: number
}

/**
 * Cliente Supabase falso: cada chamada encadeada é registrada, e o resultado
 * vem de `respond(call)`. Basta para conferir a ordem e o conteúdo das
 * gravações sem banco.
 */
function fakeAdmin(respond: (call: Call) => Result) {
  const calls: Call[] = []
  const client = {
    from(table: string) {
      const call: Call = { table, op: "select", filters: [] }
      calls.push(call)
      const builder: Record<string, unknown> = {}
      const chain =
        (name: string) =>
        (...args: unknown[]) => {
          if (["insert", "update", "delete", "upsert"].includes(name)) {
            call.op = name
            call.payload = args[0]
          } else if (name !== "select" || call.op === "select") {
            call.filters.push([name, ...args])
          }
          return builder
        }
      for (const name of [
        "select",
        "insert",
        "update",
        "delete",
        "eq",
        "neq",
        "is",
        "in",
        "ilike",
        "or",
        "order",
        "limit",
        "gte",
      ]) {
        builder[name] = chain(name)
      }
      const resolve = () =>
        Promise.resolve({ data: null, error: null, ...respond(call) })
      builder.single = resolve
      builder.maybeSingle = resolve
      builder.then = (
        ok: (value: unknown) => unknown,
        ko: (e: unknown) => unknown,
      ) => resolve().then(ok, ko)
      return builder
    },
    rpc: vi.fn(async () => ({ data: 7, error: null })),
  }
  return { admin: client as unknown as SupabaseClient, calls }
}

function signupEvent(id = "evt-1") {
  return {
    id,
    type: "signup",
    occurredAt: "2026-12-03T11:59:00Z",
    data: {
      userId: "u1",
      email: "Ana@Exemplo.de",
      name: "Ana Muster",
      locale: "de",
    },
  }
}

function checkoutAbandonedEvent(id = "evt-abandono") {
  return {
    id,
    type: "checkout_abandoned",
    occurredAt: "2026-12-03T11:59:00Z",
    data: {
      purchaseId: "p9",
      email: "Kai@Beispiel.de",
      name: "Kai Beispiel",
      status: "pending",
      currency: "eur",
      total: 49,
      provider: "stripe",
      startedAt: "2026-12-03T11:20:00Z",
      items: ["HoReCa Alemanha"],
    },
  }
}

function signed(event: unknown, timestamp = NOW_S) {
  const body = JSON.stringify(event)
  return { body, signature: buildSignatureHeader(SECRET, timestamp, body) }
}

describe("assinatura HMAC", () => {
  it("aceita o corpo assinado dentro da janela", () => {
    const { body, signature } = signed({ a: 1 })
    expect(
      verifySignature({
        secret: SECRET,
        header: signature,
        body,
        nowSeconds: NOW_S,
      }),
    ).toBe(true)
  })

  it("recusa corpo alterado, segredo errado e cabeçalho ausente", () => {
    const { body, signature } = signed({ a: 1 })
    expect(
      verifySignature({
        secret: SECRET,
        header: signature,
        body: body + " ",
        nowSeconds: NOW_S,
      }),
    ).toBe(false)
    expect(
      verifySignature({
        secret: "outro",
        header: signature,
        body,
        nowSeconds: NOW_S,
      }),
    ).toBe(false)
    expect(
      verifySignature({
        secret: SECRET,
        header: null,
        body,
        nowSeconds: NOW_S,
      }),
    ).toBe(false)
    expect(
      verifySignature({
        secret: SECRET,
        header: "t=abc,v1=zz",
        body,
        nowSeconds: NOW_S,
      }),
    ).toBe(false)
  })

  it("recusa assinatura velha (reenvio de corpo capturado)", () => {
    const { body, signature } = signed({ a: 1 }, NOW_S - 301)
    expect(
      verifySignature({
        secret: SECRET,
        header: signature,
        body,
        nowSeconds: NOW_S,
      }),
    ).toBe(false)
  })
})

describe("tokens de integração", () => {
  it("gera token com prefixo e hash estável", () => {
    const token = generateIntegrationToken()
    expect(token.startsWith("orb_")).toBe(true)
    expect(hashIntegrationToken(token)).toBe(hashIntegrationToken(token))
    expect(hashIntegrationToken(token)).not.toContain(token)
  })

  it("lê só Bearer com o prefixo do Orbit", () => {
    expect(parseBearerToken("Bearer orb_abc")).toBe("orb_abc")
    expect(parseBearerToken("bearer orb_abc")).toBe("orb_abc")
    expect(parseBearerToken("Bearer outra_coisa")).toBeNull()
    expect(parseBearerToken(null)).toBeNull()
  })

  it("mantém leitura e escrita separadas", () => {
    expect(hasScope(["read"], "read")).toBe(true)
    expect(hasScope(["read"], "write")).toBe(false)
    expect(hasScope(["write"], "read")).toBe(false)
    expect(hasScope(["read", "write"], "write")).toBe(true)
  })
})

describe("autenticação da API", () => {
  const token = "orb_token-de-teste"

  it("devolve o tenant do token, nunca do pedido", async () => {
    const { admin } = fakeAdmin((call) =>
      call.table === "integration_tokens" && call.op === "select"
        ? {
            data: {
              id: "t1",
              tenant_id: "tenant-a",
              scopes: ["read"],
              revoked_at: null,
            },
          }
        : {},
    )
    await expect(
      authenticateIntegration(admin, `Bearer ${token}`, "read"),
    ).resolves.toEqual({
      ok: true,
      tenantId: "tenant-a",
      tokenId: "t1",
    })
  })

  it("barra token revogado, desconhecido e escopo que falta", async () => {
    const revogado = fakeAdmin(() => ({
      data: {
        id: "t1",
        tenant_id: "a",
        scopes: ["read"],
        revoked_at: "2026-12-01",
      },
    }))
    expect(
      await authenticateIntegration(revogado.admin, `Bearer ${token}`, "read"),
    ).toMatchObject({ ok: false, status: 401 })

    const desconhecido = fakeAdmin(() => ({ data: null }))
    expect(
      await authenticateIntegration(
        desconhecido.admin,
        `Bearer ${token}`,
        "read",
      ),
    ).toMatchObject({ ok: false, status: 401 })

    const soLeitura = fakeAdmin(() => ({
      data: { id: "t1", tenant_id: "a", scopes: ["read"], revoked_at: null },
    }))
    expect(
      await authenticateIntegration(
        soLeitura.admin,
        `Bearer ${token}`,
        "write",
      ),
    ).toMatchObject({ ok: false, status: 403 })
  })
})

describe("contrato dos eventos", () => {
  it("normaliza o e-mail e aceita os cinco tipos", () => {
    const parsed = easyProspectEventSchema.parse(signupEvent())
    expect(parsed.type === "signup" && parsed.data.email).toBe("ana@exemplo.de")

    for (const event of [
      {
        id: "e2",
        type: "sample_download",
        occurredAt: "2026-12-03T10:00:00Z",
        data: { email: "a@b.de", via: "form" },
      },
      {
        id: "e3",
        type: "support_message",
        occurredAt: "2026-12-03T10:00:00Z",
        data: {
          messageId: "m1",
          name: "Ana",
          email: "a@b.de",
          subject: "Frage",
          message: "Hallo",
        },
      },
      {
        id: "e4",
        type: "purchase",
        occurredAt: "2026-12-03T10:00:00Z",
        data: {
          purchaseId: "p1",
          email: "a@b.de",
          currency: "eur",
          subtotal: 100,
          discount: 0,
          total: 100,
          paidAt: "2026-12-03T10:00:00Z",
          items: [{ title: "Estudo", price: 100 }],
        },
      },
      checkoutAbandonedEvent(),
    ]) {
      expect(easyProspectEventSchema.safeParse(event).success).toBe(true)
    }
  })

  it("compra não concluída exige status conhecido e ao menos um estudo", () => {
    const evento = checkoutAbandonedEvent()
    expect(
      easyProspectEventSchema.safeParse({
        ...evento,
        data: { ...evento.data, status: "paid" },
      }).success,
    ).toBe(false)
    expect(
      easyProspectEventSchema.safeParse({
        ...evento,
        data: { ...evento.data, items: [] },
      }).success,
    ).toBe(false)
  })

  it("recusa tipo desconhecido e compra sem itens", () => {
    expect(
      easyProspectEventSchema.safeParse({ ...signupEvent(), type: "refund" })
        .success,
    ).toBe(false)
    expect(
      easyProspectEventSchema.safeParse({
        id: "e4",
        type: "purchase",
        occurredAt: "2026-12-03T10:00:00Z",
        data: {
          purchaseId: "p1",
          email: "a@b.de",
          currency: "EUR",
          subtotal: 1,
          discount: 0,
          total: 1,
          paidAt: "2026-12-03T10:00:00Z",
          items: [],
        },
      }).success,
    ).toBe(false)
  })
})

describe("origem do cadastro", () => {
  it("anota como conheceu e o link de campanha na nota do lead", () => {
    const evento = easyProspectEventSchema.parse({
      ...signupEvent(),
      data: {
        ...signupEvent().data,
        origin: "camara",
        utm: { source: "parceria", medium: null, campaign: "ahk-jan27" },
      },
    })
    if (evento.type !== "signup") throw new Error("tipo")
    expect(signupNote(evento.occurredAt, evento.data)).toBe(
      "Cadastro na Easy Prospect em 2026-12-03 (idioma de). " +
        "Como conheceu: câmara de comércio ou associação. " +
        "Link de campanha: parceria / - / ahk-jan27 (source / medium / campaign).",
    )
  })

  it("sem origem, a nota continua a de antes", () => {
    const evento = easyProspectEventSchema.parse(signupEvent())
    if (evento.type !== "signup") throw new Error("tipo")
    expect(signupNote(evento.occurredAt, evento.data)).toBe(
      "Cadastro na Easy Prospect em 2026-12-03 (idioma de).",
    )
  })

  it("origem desconhecida não recusa o cadastro, só some", () => {
    const evento = easyProspectEventSchema.parse({
      ...signupEvent(),
      data: { ...signupEvent().data, origin: "tiktok", utm: "x" },
    })
    if (evento.type !== "signup") throw new Error("tipo")
    expect(evento.data.origin).toBeNull()
    expect(evento.data.utm).toBeNull()
  })
})

describe("busca", () => {
  it("escapa curingas do ilike", () => {
    expect(escapeLike("a_b%c")).toBe("a\\_b\\%c")
  })

  it("tira caracteres que mudam a sintaxe do filtro or", () => {
    expect(searchPattern("acme,email.eq.x")).toBe("%acme email.eq.x%")
    expect(searchPattern("  ")).toBeNull()
  })
})

describe("recebimento de evento", () => {
  it("recusa assinatura inválida sem tocar no banco", async () => {
    const { admin, calls } = fakeAdmin(() => ({}))
    const { body } = signed(signupEvent())
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature: "t=1,v1=" + "0".repeat(64),
      now: NOW,
    })
    expect(result.status).toBe(401)
    expect(calls).toHaveLength(0)
  })

  it("recusa evento fora do contrato com 422", async () => {
    const { admin } = fakeAdmin(() => ({}))
    const { body, signature } = signed({
      id: "x",
      type: "signup",
      occurredAt: "ontem",
      data: {},
    })
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })
    expect(result.status).toBe(422)
  })

  it("cadastro novo vira lead com a origem Easy Prospect", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "leads" && call.op === "insert")
        return { data: { id: "lead-1" } }
      if (call.table === "lead_sources" && call.op === "insert")
        return { data: { id: "src-1" } }
      if (call.table === "lead_statuses") return { data: { id: "st-1" } }
      return {}
    })
    const { body, signature } = signed(signupEvent())
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })

    expect(result).toMatchObject({
      status: 200,
      body: {
        ok: true,
        status: "done",
        result: { leadId: "lead-1", created: true },
      },
    })
    const insert = calls.find((c) => c.table === "leads" && c.op === "insert")
    expect(insert?.payload).toMatchObject({
      tenant_id: "tenant",
      name: "Ana Muster",
      email: "ana@exemplo.de",
      source_id: "src-1",
      status_id: "st-1",
    })
    const done = calls.find(
      (c) => c.table === "integration_events" && c.op === "update",
    )
    expect(done?.payload).toMatchObject({ status: "done" })
  })

  it("e-mail que já é lead ganha uma nota em vez de lead duplicado", async () => {
    const { admin, calls } = fakeAdmin((call) =>
      call.table === "leads" && call.op === "select"
        ? { data: { id: "lead-velho", converted_at: null } }
        : {},
    )
    const { body, signature } = signed(signupEvent())
    await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })

    expect(calls.some((c) => c.table === "leads" && c.op === "insert")).toBe(
      false,
    )
    const nota = calls.find(
      (c) => c.table === "lead_activities" && c.op === "insert",
    )
    expect(nota?.payload).toMatchObject({
      lead_id: "lead-velho",
      type: "note",
      tenant_id: "tenant",
    })
  })

  it("reenvio de evento já processado devolve 200 sem gravar de novo", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "integration_events" && call.op === "insert") {
        return { error: { code: "23505", message: "duplicate" } }
      }
      if (call.table === "integration_events" && call.op === "select") {
        return {
          data: {
            status: "done",
            received_at: NOW.toISOString(),
            result: { leadId: "lead-1" },
          },
        }
      }
      return {}
    })
    const { body, signature } = signed(signupEvent())
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })

    expect(result).toMatchObject({ status: 200, body: { duplicate: true } })
    expect(calls.some((c) => c.table === "leads")).toBe(false)
  })

  it("evento em processamento recente pede para tentar depois (409)", async () => {
    const { admin } = fakeAdmin((call) => {
      if (call.table === "integration_events" && call.op === "insert")
        return { error: { code: "23505", message: "dup" } }
      if (call.table === "integration_events" && call.op === "select") {
        return {
          data: {
            status: "processing",
            received_at: new Date(NOW.getTime() - 1000).toISOString(),
          },
        }
      }
      return {}
    })
    const { body, signature } = signed(signupEvent())
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })
    expect(result.status).toBe(409)
  })

  it("reserva abandonada é retomada e processada", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "integration_events" && call.op === "insert")
        return { error: { code: "23505", message: "dup" } }
      if (call.table === "integration_events" && call.op === "select") {
        return {
          data: {
            status: "processing",
            received_at: new Date(
              NOW.getTime() - STALE_PROCESSING_MS - 1,
            ).toISOString(),
          },
        }
      }
      if (call.table === "integration_events" && call.op === "update")
        return { data: [{ event_id: "evt-1" }] }
      if (call.table === "leads" && call.op === "insert")
        return { data: { id: "lead-1" } }
      if (call.table === "lead_sources") return { data: { id: "src" } }
      return {}
    })
    const { body, signature } = signed(signupEvent())
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })
    expect(result.status).toBe(200)
    expect(calls.some((c) => c.table === "leads" && c.op === "insert")).toBe(
      true,
    )
  })

  it("falha no processamento apaga a reserva e devolve 500 para reenviar", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "leads" && call.op === "insert")
        return { error: { message: "banco fora" } }
      if (call.table === "lead_sources") return { data: { id: "src" } }
      return {}
    })
    const { body, signature } = signed(signupEvent())
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })
    expect(result.status).toBe(500)
    const apagou = calls.find(
      (c) => c.table === "integration_events" && c.op === "delete",
    )
    expect(apagou?.filters).toContainEqual(["eq", "status", "processing"])
  })

  it("compra cria cliente, fatura paga, itens e pagamento", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "companies" && call.op === "insert")
        return { data: { id: "co-1" } }
      if (call.table === "contacts" && call.op === "insert")
        return { data: { id: "ct-1" } }
      if (call.table === "tenants") return { data: { invoice_prefix: "INV-" } }
      if (call.table === "invoices" && call.op === "insert") {
        return {
          data: {
            id: "inv-1",
            company_id: "co-1",
            formatted_number: "INV-000007",
          },
        }
      }
      if (
        call.op === "select" &&
        (call.table === "document_items" || call.table === "payments")
      )
        return { count: 0 }
      return {}
    })
    const event = {
      id: "evt-compra",
      type: "purchase",
      occurredAt: "2026-12-03T10:00:00Z",
      data: {
        purchaseId: "p1",
        email: "kunde@firma.de",
        name: "Kunde GmbH",
        currency: "EUR",
        subtotal: 290,
        discount: 0,
        total: 290,
        paidAt: "2026-12-03T10:00:00Z",
        provider: "stripe",
        items: [{ title: "Estudo Áustria", price: 290, leadsCount: 412 }],
      },
    }
    const { body, signature } = signed(event)
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })

    expect(result).toMatchObject({
      status: 200,
      body: { result: { invoiceId: "inv-1", number: "INV-000007" } },
    })
    expect(
      calls.find((c) => c.table === "invoices" && c.op === "insert")?.payload,
    ).toMatchObject({
      status: 2,
      reference_no: "EP-p1",
      currency: "EUR",
      total: 290,
      company_id: "co-1",
      formatted_number: "INV-000007",
    })
    expect(
      calls.find((c) => c.table === "document_items" && c.op === "insert")
        ?.payload,
    ).toEqual([
      expect.objectContaining({
        rel_id: "inv-1",
        rate: 290,
        description: "Estudo Áustria (412 empresas)",
      }),
    ])
    expect(
      calls.find((c) => c.table === "payments" && c.op === "insert")?.payload,
    ).toMatchObject({
      invoice_id: "inv-1",
      amount: 290,
      transaction_id: "p1",
    })
  })

  it("compra reenviada com a fatura já criada só completa o que faltou", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "invoices" && call.op === "select") {
        return {
          data: {
            id: "inv-1",
            company_id: "co-1",
            formatted_number: "INV-000007",
          },
        }
      }
      if (call.table === "document_items" && call.op === "select")
        return { count: 1 }
      if (call.table === "payments" && call.op === "select") return { count: 0 }
      return {}
    })
    const event = {
      id: "evt-compra",
      type: "purchase",
      occurredAt: "2026-12-03T10:00:00Z",
      data: {
        purchaseId: "p1",
        email: "kunde@firma.de",
        currency: "EUR",
        subtotal: 290,
        discount: 0,
        total: 290,
        paidAt: "2026-12-03T10:00:00Z",
        items: [{ title: "Estudo", price: 290 }],
      },
    }
    const { body, signature } = signed(event)
    await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })

    expect(
      calls.some(
        (c) =>
          c.op === "insert" &&
          ["invoices", "companies", "contacts", "document_items"].includes(
            c.table,
          ),
      ),
    ).toBe(false)
    expect(calls.some((c) => c.table === "payments" && c.op === "insert")).toBe(
      true,
    )
  })

  it("compra não concluída vira lead com a tentativa anotada", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "leads" && call.op === "insert")
        return { data: { id: "lead-9" } }
      if (call.table === "lead_sources" && call.op === "insert")
        return { data: { id: "src-1" } }
      if (call.table === "lead_statuses") return { data: { id: "st-1" } }
      return {}
    })
    const { body, signature } = signed(checkoutAbandonedEvent())
    const result = await receiveEasyProspectEvent({
      admin,
      tenantId: "tenant",
      secret: SECRET,
      body,
      signature,
      now: NOW,
    })

    expect(result).toMatchObject({
      status: 200,
      body: { ok: true, status: "done", result: { leadId: "lead-9" } },
    })
    const insert = calls.find((c) => c.table === "leads" && c.op === "insert")
    expect(insert?.payload).toMatchObject({
      tenant_id: "tenant",
      name: "Kai Beispiel",
      email: "kai@beispiel.de",
      source_id: "src-1",
    })
    const nota = (insert?.payload as { description: string }).description
    expect(nota).toContain("2026-12-03")
    expect(nota).toContain("HoReCa Alemanha")
    expect(nota).toContain("49.00 EUR, stripe")
    expect(nota).toContain("não foi concluído")
  })

  it("pagamento recusado diz que foi recusado", () => {
    const evento = easyProspectEventSchema.parse({
      ...checkoutAbandonedEvent(),
      data: {
        ...checkoutAbandonedEvent().data,
        status: "failed",
        provider: null,
      },
    })
    if (evento.type !== "checkout_abandoned") throw new Error("tipo")
    const nota = checkoutAbandonedNote(evento.data)
    expect(nota).toContain("recusado")
    expect(nota).toContain("(49.00 EUR, compra p9)")
  })
})
