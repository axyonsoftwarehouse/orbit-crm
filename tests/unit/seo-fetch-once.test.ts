import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const lookupMock = vi.hoisted(() => vi.fn())

vi.mock("node:dns/promises", () => ({ lookup: lookupMock }))

import {
  SeoFetchError,
  fetchHtml,
  fetchOnce,
  fetchText,
} from "@/server/seo/fetch-page"

const originalFetch = global.fetch

describe("fetchOnce", () => {
  beforeEach(() => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }])
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.clearAllMocks()
  })

  it("devolve 301 com location absoluta e html null", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 301,
        headers: { location: "/novo" },
      }),
    )
    global.fetch = fetchMock as unknown as typeof fetch

    const step = await fetchOnce("https://ex.com/a")

    expect(step).toMatchObject({
      status: 301,
      location: "https://ex.com/novo",
      html: null,
    })
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" })
  })

  it("devolve 404 sem lançar", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response("nada", {
        status: 404,
        headers: { "content-type": "text/html" },
      }),
    ) as unknown as typeof fetch

    const step = await fetchOnce("https://ex.com/x")

    expect(step.status).toBe(404)
  })

  it("não lê corpo que não é HTML", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response("%PDF", {
        status: 200,
        headers: { "content-type": "application/pdf" },
      }),
    ) as unknown as typeof fetch

    const step = await fetchOnce("https://ex.com/a.pdf")

    expect(step.status).toBe(200)
    expect(step.html).toBeNull()
  })

  it("bloqueia endereço privado", async () => {
    lookupMock.mockResolvedValue([{ address: "10.0.0.1", family: 4 }])
    global.fetch = vi.fn() as unknown as typeof fetch

    await expect(fetchOnce("https://ex.com/")).rejects.toBeInstanceOf(
      SeoFetchError,
    )
  })

  it("respeita o tempo", async () => {
    global.fetch = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          )
        }),
    ) as unknown as typeof fetch

    await expect(fetchOnce("https://ex.com/", 50)).rejects.toBeInstanceOf(
      SeoFetchError,
    )
  })
})

describe("fetchText", () => {
  beforeEach(() => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }])
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.clearAllMocks()
  })

  it("lê texto puro e XML", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("User-agent: *", {
        status: 200,
        headers: { "content-type": "text/plain" },
      }),
    )
    global.fetch = fetchMock as unknown as typeof fetch

    await expect(fetchText("https://ex.com/robots.txt")).resolves.toBe(
      "User-agent: *",
    )
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" })
  })

  it("devolve null fora de 2xx (inclui redirecionamento)", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("nada", { status: 404 }))
      .mockResolvedValueOnce(
        new Response(null, { status: 301, headers: { location: "/x" } }),
      ) as unknown as typeof fetch

    await expect(fetchText("https://ex.com/robots.txt")).resolves.toBeNull()
    await expect(fetchText("https://ex.com/robots.txt")).resolves.toBeNull()
  })

  it("bloqueia endereço privado", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }])
    const fetchMock = vi.fn()
    global.fetch = fetchMock as unknown as typeof fetch

    await expect(
      fetchText("https://ex.com/sitemap.xml"),
    ).rejects.toBeInstanceOf(SeoFetchError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("recusa corpo acima do limite", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response("x".repeat(2_000_001), {
        status: 200,
        headers: { "content-type": "application/xml" },
      }),
    ) as unknown as typeof fetch

    await expect(
      fetchText("https://ex.com/sitemap.xml"),
    ).rejects.toBeInstanceOf(SeoFetchError)
  })
})

/** Corpo em pedaços de 100 kB, sem content-length; conta quantos foram lidos. */
function chunkedBody(chunks: number, delayMs = 0) {
  const state = { pulled: 0, cancelled: false }
  const chunk = new Uint8Array(100_000).fill(120)
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs))
      if (state.pulled >= chunks) {
        controller.close()
        return
      }
      state.pulled++
      controller.enqueue(chunk)
    },
    cancel() {
      state.cancelled = true
    },
  })
  return { body, state }
}

describe("leitura do corpo com limite (streaming)", () => {
  beforeEach(() => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }])
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.clearAllMocks()
  })

  it.each([
    ["fetchOnce", (u: string) => fetchOnce(u)],
    ["fetchText", (u: string) => fetchText(u)],
    ["fetchHtml", (u: string) => fetchHtml(u)],
  ] as const)(
    "%s para de ler ao passar de 2 MB sem content-length",
    async (_name, run) => {
      const { body, state } = chunkedBody(100) // 10 MB disponíveis
      global.fetch = vi.fn().mockResolvedValue(
        new Response(body, {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      ) as unknown as typeof fetch

      const error = await run("https://ex.com/").catch((e: unknown) => e)
      expect(error).toBeInstanceOf(SeoFetchError)
      expect((error as Error).message).toBe("A página excede o limite de 2 MB.")
      expect(state.pulled).toBeLessThan(30)
      expect(state.cancelled).toBe(true)
    },
  )

  it("lê corpo em pedaços abaixo do limite", async () => {
    const { body } = chunkedBody(3)
    global.fetch = vi.fn().mockResolvedValue(
      new Response(body, {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    ) as unknown as typeof fetch

    const step = await fetchOnce("https://ex.com/")
    expect(step.pageSizeBytes).toBe(300_000)
    expect(step.html).toHaveLength(300_000)
  })

  it("responseTimeMs mede até os cabeçalhos, não o corpo", async () => {
    const { body } = chunkedBody(3, 80)
    global.fetch = vi.fn().mockResolvedValue(
      new Response(body, {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    ) as unknown as typeof fetch

    const step = await fetchOnce("https://ex.com/")
    expect(step.responseTimeMs).toBeLessThan(150)
  })

  it("responseTimeMs não conta a resolução de DNS", async () => {
    lookupMock.mockImplementation(
      () =>
        new Promise((r) =>
          setTimeout(() => r([{ address: "93.184.216.34", family: 4 }]), 200),
        ),
    )
    global.fetch = vi.fn().mockResolvedValue(
      new Response("<p>oi</p>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    ) as unknown as typeof fetch

    const step = await fetchOnce("https://ex.com/")
    expect(step.responseTimeMs).toBeLessThan(150)
  })
})
