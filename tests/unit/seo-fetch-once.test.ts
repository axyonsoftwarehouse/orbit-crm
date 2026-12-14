import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const lookupMock = vi.hoisted(() => vi.fn())

vi.mock("node:dns/promises", () => ({ lookup: lookupMock }))

import { SeoFetchError, fetchOnce, fetchText } from "@/server/seo/fetch-page"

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
