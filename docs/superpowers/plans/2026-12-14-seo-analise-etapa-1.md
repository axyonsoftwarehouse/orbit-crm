# Análise de SEO, etapa 1 (site inteiro, PageSpeed e resumo): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A auditoria de um site do módulo de SEO passa a rastrear até 50 páginas, apontar problemas por página e entre páginas, medir o desempenho pelo PageSpeed Insights e gerar um resumo por IA mais honesto, mostrado em abas na página do site.

**Architecture:** Um rastreador novo em `src/server/seo/site/` busca uma URL por vez (sem seguir redirecionamentos, para enxergar cadeias), analisa cada HTML uma vez e produz páginas "magras"; funções puras geram os problemas por página e entre páginas. `runSeoAudit` passa a gravar um resultado `version: 2`, que mantém no nível de cima todos os campos da versão 1 (página principal), de modo que o portal e o PDF continuam iguais. O PageSpeed é um cliente HTTP simples que nunca derruba a auditoria.

**Tech Stack:** Next.js 15 (server actions, server components), TypeScript, `node-html-parser` (já usado), Vitest, next-intl, Supabase.

**Spec:** `docs/superpowers/specs/2026-12-14-seo-analise-design.md` (seção "Etapa 1").

## Global Constraints

- Limites do rastreamento: **50 páginas**, **4 em paralelo**, só o mesmo site, respeitando `robots.txt`; ao estourar o orçamento de tempo, encerra e marca `partial: true`.
- Limiares (copiados do desenho): título < 10 ou > 60 caracteres; meta description < 70 ou > 160; conteúdo raso < 150 palavras (só em página indexável); resposta lenta > 1500 ms; página funda com profundidade ≥ 5.
- PageSpeed: estratégia `mobile`, página principal + até 2 páginas mais rasas; `PAGESPEED_API_KEY` opcional (server-only).
- Toda busca de página passa pelas proteções de `src/server/seo/fetch-page.ts` (IP privado, 2 MB, tempo).
- O resultado `version: 2` mantém no nível de cima `url`, `finalUrl`, `statusCode`, `fetchedAt`, `responseTimeMs`, `pageSizeBytes`, `checks`, `summary` da página principal; as colunas de `seo_audits` (`score`, `checks_total`, `issues_total`, `major_issues`, `moderate_issues`, `minor_issues`) continuam vindo do `summary` da página principal. Portal e PDF não mudam.
- Textos novos nos três arquivos `src/messages/{pt-BR,de-DE,en}.json`, mesmas chaves, nenhuma vazia (`tests/unit/i18n-base.test.ts`). Problemas novos são guardados como **tipo + dados** e traduzidos na tela; nunca texto pronto em português no banco.
- Resumo por IA: regras de escrita do desenho; idioma de quem pede; continua sob demanda e respeitando `checkAiBudget`/`recordAiUsage` com `purpose: "seo"`.
- Nada nesta etapa toca o portal do cliente, o PDF, o Search Console ou concorrentes.
- Sem migration nesta etapa (tudo cabe em `seo_audits.result`).
- Antes de concluir: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Commits `tipo: descrição` em português, `git add` com arquivos explícitos.

## Review Focus

1. **Site feito em JavaScript (casca de app):** a página recebe `javascript-rendering-suspected` e **não** recebe `thin-content` nem `missing-h1`. Teste na Task 2 e na Task 4.
2. **`www` e sem `www`, `http` e `https` misturados** (no sitemap, nos links ou no redirecionamento da página inicial): tratados como o mesmo site; o redirecionamento `http → https` da página inicial não vira página quebrada nem cadeia. Teste na Task 3 e na Task 5.
3. **Links que não são páginas** (`mailto:`, `tel:`, `#âncora`, PDF, imagem, `?utm_*`): não entram na fila nem viram "link quebrado"; a mesma página com âncoras diferentes conta uma vez. Teste na Task 3 e na Task 5.
4. **Auditorias antigas (`version: 1`) já gravadas:** a página do site abre sem erro, as abas "Páginas" e "Desempenho" mostram "Rode uma nova análise para ver esta parte", e o resumo por IA ainda funciona. Teste na Task 7 e na Task 8.
5. **Rastreamento parcial (tempo esgotado) ou PageSpeed falhando (sem chave, cota, 429, timeout):** a auditoria termina com status 2; páginas órfãs não são calculadas quando `partial`; o PageSpeed mostra o erro só na aba dele. Teste na Task 5, Task 6 e Task 7.

---

## Estrutura de arquivos

| Arquivo                                                                                                                                                              | Responsabilidade                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `src/server/seo/fetch-page.ts` (modificar)                                                                                                                           | + `fetchOnce`: uma requisição, sem seguir redirecionamento |
| `src/server/seo/site/types.ts` (criar)                                                                                                                               | tipos do rastreamento, tipos de problema e gravidades      |
| `src/server/seo/site/analyze-page.ts` (criar)                                                                                                                        | HTML → `CrawledPage` (um parse por página)                 |
| `src/server/seo/site/discovery.ts` (criar)                                                                                                                           | normalizar URL, mesmo site, sitemap, robots                |
| `src/server/seo/site/crawl.ts` (criar)                                                                                                                               | fila em largura, concorrência, limite e prazo              |
| `src/server/seo/site/issues.ts` (criar)                                                                                                                              | problemas por página, entre páginas e resumo do site       |
| `src/server/seo/pagespeed.ts` (criar)                                                                                                                                | cliente do PageSpeed Insights e escolha das URLs           |
| `src/server/seo/audit.ts` (modificar)                                                                                                                                | `runSeoAudit` v2 e `isSiteAudit`                           |
| `src/server/seo/ai-summary.ts` (modificar)                                                                                                                           | prompt novo, dados do site, idioma                         |
| `src/server/actions/seo.ts`, `src/server/seo/scheduled.ts`, `src/app/api/cron/seo/route.ts`, `src/app/app/seo/page.tsx`, `src/app/app/seo/[id]/page.tsx` (modificar) | prazo da função e locale                                   |
| `src/app/app/seo/[id]/site-tabs.tsx`, `site-issues-list.tsx`, `site-pages-table.tsx`, `pagespeed-panel.tsx` (criar)                                                  | abas e componentes de exibição                             |
| `src/messages/{pt-BR,de-DE,en}.json` (modificar)                                                                                                                     | textos novos                                               |
| `src/lib/env.ts`, `.env.example`, `AGENTS.md`, `docs/checklist-producao.md`, `src/server/platform/env-health.ts` (modificar)                                         | `PAGESPEED_API_KEY`                                        |

---

### Task 1: `fetchOnce`, uma requisição sem seguir redirecionamento

**Files:**

- Modify: `src/server/seo/fetch-page.ts`
- Test: `tests/unit/seo-fetch-once.test.ts`

**Interfaces:**

- Produces:

  ```ts
  export type FetchStep = {
    url: string // URL pedida
    status: number
    location: string | null // absoluta, só em 301/302/303/307/308
    headers: Record<string, string>
    html: string | null // null se não for text/html ou se for 3xx
    contentType: string
    responseTimeMs: number
    pageSizeBytes: number
  }
  export async function fetchOnce(
    rawUrl: string,
    timeoutMs?: number,
  ): Promise<FetchStep>
  ```

  Lança `SeoFetchError` para URL inválida, endereço bloqueado, DNS, rede, tempo e HTML acima de 2 MB. 4xx/5xx **não** lançam (voltam com `status`).

- [ ] **Step 1: Escrever os testes falhando** (mock de `global.fetch` e de `node:dns/promises` `lookup` devolvendo `93.184.216.34`)
  - `devolve 301 com location absoluta e html null` — `fetch` responde 301 `location: /novo` para `https://ex.com/a` → `{ status: 301, location: "https://ex.com/novo", html: null }`; `fetch` foi chamado com `redirect: "manual"`.
  - `devolve 404 sem lançar` → `status: 404`.
  - `não lê corpo que não é HTML` — `content-type: application/pdf` → `html: null`, `status: 200`.
  - `bloqueia endereço privado` — `lookup` → `10.0.0.1` → rejeita com `SeoFetchError`.
  - `respeita o tempo` — `fetch` que nunca resolve e `timeoutMs: 50` → rejeita com `SeoFetchError`.
- [ ] **Step 2:** `npx vitest run tests/unit/seo-fetch-once.test.ts` → FAIL (`fetchOnce` não existe).
- [ ] **Step 3: Implementar `fetchOnce`** reaproveitando `assertPublicUrl`, `USER_AGENT`, `MAX_BYTES` e `TIMEOUT_MS` (padrão). `fetchHtml` continua como está.
- [ ] **Step 4:** rodar o teste → PASS; rodar `tests/unit/seo-audit.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(seo): busca de uma URL sem seguir redirecionamento`.

---

### Task 2: análise de uma página (`analyzePage`)

**Files:**

- Create: `src/server/seo/site/types.ts`, `src/server/seo/site/analyze-page.ts`
- Test: `tests/unit/seo-analyze-page.test.ts`

**Interfaces:**

- Consumes: `FetchStep` (Task 1).
- Produces (em `types.ts`):

  ```ts
  export type CrawledPage = {
    url: string
    depth: number
    status: number | null // null = falha de rede/bloqueio
    fetchError: string | null
    redirectUrl: string | null
    responseTimeMs: number | null
    isHtml: boolean
    title: string | null
    metaDescription: string | null // cortada em 200 caracteres
    h1Count: number
    headingOrder: number[] // níveis na ordem do documento
    wordCount: number
    imagesTotal: number
    imagesMissingAlt: number
    canonicalUrl: string | null // do HTML, absoluta
    headerCanonicalUrl: string | null // do cabeçalho Link rel=canonical
    isIndexable: boolean // false com noindex em meta robots ou X-Robots-Tag
    javascriptShell: boolean
    contentHash: string | null // sha256 do texto visível normalizado, 16 hex
    links: string[] // hrefs crus de <a>, resolvidos depois pela Task 3
  }
  ```

  `export function analyzePage(step: FetchStep, depth: number): CrawledPage`
  `export function failedPage(url: string, depth: number, error: string): CrawledPage`

- [ ] **Step 1: Testes falhando**
  - `extrai título, descrição, H1 e ordem dos títulos` — HTML com `<h1>`, `<h3>` → `h1Count: 1`, `headingOrder: [1, 3]`.
  - `conta imagens sem alt` — 3 `<img>`, 1 com `alt=""`, 1 sem `alt` → `imagesTotal: 3`, `imagesMissingAlt: 1` (alt vazio é decorativo e não conta).
  - `noindex por meta e por cabeçalho` — `<meta name="robots" content="noindex">` → `isIndexable: false`; cabeçalho `x-robots-tag: noindex` → `false`.
  - `canonical do HTML e do cabeçalho` — `<link rel="canonical" href="/a">` e `link: <https://ex.com/b>; rel="canonical"` → `canonicalUrl: "https://ex.com/a"`, `headerCanonicalUrl: "https://ex.com/b"`.
  - `detecta casca de app em JavaScript` — `<body><div id="root"></div><script src="/app.js"></script></body>` → `javascriptShell: true`, `wordCount < 50`.
  - `página normal não é casca` — 200 palavras com um `<script>` → `javascriptShell: false`.
  - `mesmo texto gera o mesmo contentHash; texto diferente gera outro`.
  - `3xx guarda redirectUrl e isHtml false`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar.** Um `parse` por página. Texto visível = `body` sem `script,style,noscript,svg,template`, espaços colapsados. Casca de app: `wordCount < 50` **e** existe `<script>` **e** (há elemento com id `root`, `app`, `__next`, `__nuxt` ou `svelte` **ou** há `<noscript>`).
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** `feat(seo): análise de página para o rastreamento do site`.

---

### Task 3: descoberta (URLs, sitemap e robots)

**Files:**

- Create: `src/server/seo/site/discovery.ts`
- Test: `tests/unit/seo-discovery.test.ts`

**Interfaces:**

- Produces:

  ```ts
  export function siteKey(host: string): string // minúsculo, sem "www."
  export function isSameSite(url: string, siteHost: string): boolean
  export function normalizeUrl(href: string, base: string): string | null
  export function parseSitemap(xml: string): {
    urls: string[]
    sitemaps: string[]
  }
  export function parseRobots(
    txt: string,
    userAgent: string,
  ): (path: string) => boolean // true = permitido
  ```

- [ ] **Step 1: Testes falhando**
  - `www e sem www, http e https são o mesmo site` — `isSameSite("http://www.ex.com/a", "ex.com")` → `true`; `"https://blog.ex.com/"` → `false`.
  - `normaliza e descarta o que não é página` — base `https://ex.com/a/`:
    - `"#topo"` → `"https://ex.com/a/"`; `"b?utm_source=x&id=2#c"` → `"https://ex.com/a/b?id=2"`;
    - `"mailto:x@ex.com"`, `"tel:123"`, `"javascript:void(0)"` → `null`;
    - `"/doc.pdf"`, `"/foto.JPG"`, `"/x.zip"` → `null` (extensões de arquivo: pdf, jpg, jpeg, png, gif, webp, svg, zip, mp4, mp3, doc, docx, xls, xlsx, ppt, pptx);
    - `"HTTPS://EX.com:443/c"` → `"https://ex.com/c"`.
  - `lê sitemap de URLs e índice de sitemaps` — `<urlset><url><loc>https://ex.com/a</loc></url></urlset>` → `urls: ["https://ex.com/a"]`; `<sitemapindex><sitemap><loc>https://ex.com/s2.xml</loc></sitemap></sitemapindex>` → `sitemaps: ["https://ex.com/s2.xml"]`.
  - `robots: grupo específico vence o genérico; Allow mais longo vence Disallow` — `User-agent: *\nDisallow: /privado\nAllow: /privado/aberto` → `/privado/x` bloqueado, `/privado/aberto/y` permitido, `/` permitido; grupo `User-agent: OrbitCRM-SEO` com `Disallow: /` bloqueia tudo.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar.** Sitemap por regex de `<loc>` dentro de `<url>`/`<sitemap>` (sem dependência nova). O agente do robots é o prefixo de `USER_AGENT` antes da `/` (`OrbitCRM-SEO`).
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** `feat(seo): descoberta de páginas por sitemap, links e robots`.

---

### Task 4: rastreador (`crawlSite`)

**Files:**

- Create: `src/server/seo/site/crawl.ts`
- Test: `tests/unit/seo-crawl.test.ts`

**Interfaces:**

- Consumes: `fetchOnce` (Task 1), `analyzePage`/`failedPage` (Task 2), funções da Task 3.
- Produces:

  ```ts
  export type CrawlOptions = {
    maxPages?: number // padrão 50
    concurrency?: number // padrão 4
    deadline: number // Date.now() limite; ao passar, para e marca partial
    fetcher?: (url: string) => Promise<FetchStep> // padrão fetchOnce (injetável nos testes)
  }
  export type CrawlResult = {
    startUrl: string
    siteHost: string // host final da página inicial, após redirecionamentos
    pages: CrawledPage[]
    sitemapUrls: string[] // normalizadas, do mesmo site
    partial: boolean
  }
  export async function crawlSite(
    startUrl: string,
    options: CrawlOptions,
  ): Promise<CrawlResult>
  ```

- [ ] **Step 1: Testes falhando** (com `fetcher` falso servindo um mapa URL → resposta)
  - `segue redirecionamento da página inicial http→https e usa o host final` — `http://ex.com/` → 301 `https://www.ex.com/`; resultado `siteHost: "www.ex.com"`, a página 301 aparece com `redirectUrl` e a de destino com `depth: 0`.
  - `descobre por links e por sitemap, sem sair do site` — link para `https://outro.com/` não é buscado.
  - `para em maxPages` — 80 links, `maxPages: 50` → `pages.length === 50`.
  - `respeita robots.txt` — `Disallow: /privado` → nenhuma URL `/privado*` buscada.
  - `marca partial quando o prazo acaba` — `deadline` já vencido após a primeira página → `partial: true`.
  - `não busca a mesma página duas vezes` — links para `/a` e `/a#x` → `/a` buscada uma vez.
  - `profundidade conta cliques a partir da inicial` — `/` → `/a` → `/b` dá `depth` 0, 1, 2.
  - `casca de app não derruba o rastreamento` — página inicial casca → `pages[0].javascriptShell === true`, resultado sem erro.
  - `falha de rede vira página com fetchError` — `fetcher` lança `SeoFetchError` em `/x` → página com `status: null`, `fetchError` preenchido.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar.** Ordem: `robots.txt` e `sitemap.xml` (até 3 sitemaps do índice, URLs só do mesmo site) buscados com o `fetcher`; falha nessas duas leituras é ignorada. A página inicial é sempre buscada (pedida pelo usuário), mesmo se o robots bloquear. Fila em largura com `concurrency` trabalhadores; URLs do sitemap entram com profundidade "desconhecida" depois das descobertas por link e recebem `depth` = profundidade do primeiro link que as alcançar, ou `-1` se nenhum alcançar (valor documentado no tipo). Para quando `pages.length === maxPages`, a fila acaba ou `Date.now() >= deadline` (nesse caso, `partial: true`).
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** `feat(seo): rastreamento do site com limite, robots e prazo`.

---

### Task 5: problemas por página, entre páginas e resumo do site

**Files:**

- Create: `src/server/seo/site/issues.ts`; Modify: `src/server/seo/site/types.ts`
- Test: `tests/unit/seo-site-issues.test.ts`

**Interfaces:**

- Consumes: `CrawlResult`, `CrawledPage`.
- Produces (em `types.ts`):

  ```ts
  export const SITE_ISSUE_SEVERITY = {
    "broken-page": "major",
    "server-error": "major",
    "fetch-failed": "moderate",
    "slow-response": "moderate",
    "noindex-page": "minor",
    "canonical-conflict": "moderate",
    "canonicalized-page": "minor",
    "deep-page": "minor",
    "javascript-rendering-suspected": "moderate",
    "missing-title": "major",
    "title-too-short": "moderate",
    "title-too-long": "minor",
    "missing-meta-description": "moderate",
    "meta-description-too-short": "minor",
    "meta-description-too-long": "minor",
    "missing-h1": "moderate",
    "multiple-h1": "minor",
    "heading-order-skip": "minor",
    "thin-content": "moderate",
    "images-missing-alt": "moderate",
    "duplicate-title": "moderate",
    "duplicate-meta-description": "minor",
    "duplicate-content": "moderate",
    "broken-internal-link": "major",
    "orphan-page": "moderate",
    "redirect-chain": "moderate",
    "redirect-loop": "major",
  } as const satisfies Record<string, SeoCheckSeverity>
  export type SiteIssueType = keyof typeof SITE_ISSUE_SEVERITY
  export type SiteIssue = {
    type: SiteIssueType
    url: string
    details?: Record<string, string | number | string[]>
  }
  export type SitePageSummary = Pick<
    CrawledPage,
    | "url"
    | "depth"
    | "status"
    | "title"
    | "wordCount"
    | "responseTimeMs"
    | "redirectUrl"
    | "isIndexable"
    | "fetchError"
  >
  export type SiteAuditResult = {
    siteHost: string
    partial: boolean
    pagesAnalyzed: number // páginas HTML com 2xx
    siteScore: number // % de páginas analisadas sem problema major/moderate
    issueCounts: { major: number; moderate: number; minor: number }
    pages: SitePageSummary[]
    issues: SiteIssue[]
  }
  ```

  `export function pageIssues(page: CrawledPage): SiteIssue[]`
  `export function crossPageIssues(crawl: CrawlResult): SiteIssue[]`
  `export function buildSiteAudit(crawl: CrawlResult): SiteAuditResult`

  O texto da nota do site na tela (Task 8): "porcentagem das páginas analisadas sem problemas graves ou moderados".

- [ ] **Step 1: Testes falhando**
  - Limiares do desenho, um teste cada: título de 9 → `title-too-short`; 61 → `title-too-long`; 10 e 60 → nenhum; descrição de 69 → curta, 161 → longa; 149 palavras indexável → `thin-content`; 149 com `noindex` → nenhum `thin-content`; `responseTimeMs: 1501` → `slow-response`, `1500` → nenhum; `depth: 5` → `deep-page`, `4` → nenhum.
  - `casca de app: só javascript-rendering-suspected` — página casca sem título nem H1 → contém `javascript-rendering-suspected`, **não** contém `thin-content` nem `missing-h1` (contém `missing-title`, que vem do HTML inicial).
  - `4xx vira broken-page, 5xx vira server-error, falha de rede vira fetch-failed, sem outras checagens`.
  - `duplicados ignoram noindex e canonicalizadas` — 2 páginas com o mesmo título → `duplicate-title` em ambas, `details.otherUrls` com a outra; se uma tiver `noindex`, nenhum.
  - `link interno quebrado` — `/a` linka `/sumiu` (404) → `broken-internal-link` em `/a` com `details.target: "https://ex.com/sumiu"`.
  - `redirecionamento da inicial http→https não é cadeia nem quebrado`.
  - `cadeia e loop` — `/x`→`/y`→`/z` (200) → um `redirect-chain` em `/x` com `details.hops` de 3 URLs; `/p`→`/q`→`/p` → um `redirect-loop`.
  - `órfã só sem partial` — URL do sitemap sem link apontando → `orphan-page`; com `partial: true` → nenhum `orphan-page`.
  - `siteScore` — 4 páginas 2xx HTML, 1 com problema major → `75`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar** (`buildSiteAudit` resolve `links` com `normalizeUrl` e guarda só `SitePageSummary` e os problemas; nenhum HTML no resultado).
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** `feat(seo): problemas por página e entre páginas do site`.

---

### Task 6: PageSpeed Insights e a variável `PAGESPEED_API_KEY`

**Files:**

- Create: `src/server/seo/pagespeed.ts`
- Modify: `src/lib/env.ts` (`PAGESPEED_API_KEY: optionalEnv`), `.env.example`, `AGENTS.md` (seção de variáveis), `docs/checklist-producao.md`, `src/server/platform/env-health.ts` (item opcional `pagespeed`, no padrão do `sentry`)
- Test: `tests/unit/seo-pagespeed.test.ts` (e o teste existente de `env-health`, se cobrir a lista de itens)

**Interfaces:**

- Consumes: `SitePageSummary` (Task 5).
- Produces:

  ```ts
  export type PageSpeedResult = {
    url: string
    performanceScore: number | null // 0–100
    lab: { lcpMs: number | null; cls: number | null; ttfbMs: number | null }
    field: {
      lcpMs: number | null
      cls: number | null
      inpMs: number | null
      ttfbMs: number | null
      category: string | null
    } | null
    error: "quota" | "timeout" | "failed" | null
  }
  export async function fetchPageSpeed(
    url: string,
    options?: { apiKey?: string; timeoutMs?: number },
  ): Promise<PageSpeedResult> // nunca lança
  export function pickPageSpeedUrls(
    homeUrl: string,
    pages: SitePageSummary[],
  ): string[] // até 3
  ```

  Endpoint `https://www.googleapis.com/pagespeedonline/v5/runPagespeed` com `url`, `strategy=mobile`, `category=performance` e `key` quando houver. Campos: `lighthouseResult.categories.performance.score` (×100), `audits["largest-contentful-paint"|"cumulative-layout-shift"|"server-response-time"].numericValue`, `loadingExperience.metrics.{LARGEST_CONTENTFUL_PAINT_MS, CUMULATIVE_LAYOUT_SHIFT_SCORE (÷100), INTERACTION_TO_NEXT_PAINT, EXPERIMENTAL_TIME_TO_FIRST_BYTE}.percentile` e `loadingExperience.overall_category`. `timeoutMs` padrão 60 000.

- [ ] **Step 1: Testes falhando** (mock de `fetch` com um JSON mínimo da API)
  - `lê nota, laboratório e campo`; `sem loadingExperience → field null`.
  - `429 → error "quota"`, `timeout → "timeout"`, `500 → "failed"`, nunca lança.
  - `manda key só quando houver`.
  - `escolhe a inicial e as 2 páginas 2xx mais rasas, sem repetir e sem redirecionamentos` — ignora `depth: -1` (só no sitemap) e devolve só a inicial quando não há outras.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** rodar → PASS (e `tests/unit/env*.test.ts`).
- [ ] **Step 5: Commit** `feat(seo): desempenho pelo PageSpeed Insights`.

---

### Task 7: `runSeoAudit` versão 2 e prazo das funções

**Files:**

- Modify: `src/server/seo/audit.ts`, `src/server/actions/seo.ts`, `src/server/seo/scheduled.ts`, `src/app/api/cron/seo/route.ts`, `src/app/app/seo/page.tsx`, `src/app/app/seo/[id]/page.tsx`
- Test: `tests/unit/seo-audit.test.ts` (acrescentar), `tests/unit/seo-audit-v2.test.ts`

**Interfaces:**

- Consumes: `crawlSite`, `buildSiteAudit`, `fetchPageSpeed`, `pickPageSpeedUrls`.
- Produces:

  ```ts
  export type SeoAuditResultV1 = /* tipo atual, version: 1 */
  export type SeoAuditResultV2 = Omit<SeoAuditResultV1, "version"> & {
    version: 2
    site: SiteAuditResult | null       // null se o rastreamento falhar por inteiro
    pageSpeed: PageSpeedResult[]
  }
  export type SeoAuditResult = SeoAuditResultV1 | SeoAuditResultV2
  export function isSiteAudit(result: SeoAuditResult): result is SeoAuditResultV2
  export async function runSeoAudit(url: string, options?: { deadline?: number }): Promise<SeoAuditResultV2>
  ```

  Constantes em `audit.ts`: `CRAWL_BUDGET_MS = 150_000` (prazo padrão do rastreamento a partir do início). Páginas e cron exportam `export const maxDuration = 300`.

- [ ] **Step 1: Testes falhando** (mock de `crawlSite` e `fetchPageSpeed`)
  - `mantém os campos da v1 no nível de cima` — `checks`, `summary.score` iguais aos de `buildChecks` da página inicial; `version: 2`.
  - `erro na página inicial continua lançando SeoFetchError` (comportamento atual preservado).
  - `rastreamento que lança vira site null e a auditoria termina`.
  - `PageSpeed com erro não derruba a auditoria`.
  - `isSiteAudit distingue v1 e v2`.
  - `as colunas de seo_audits vêm do summary da página inicial` — teste da action com Supabase falso: o `update` recebe `score`, `issues_total` etc. de `result.summary`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar.** Página inicial com `fetchHtml` + `buildChecks` (como hoje); depois `crawlSite` com `deadline: Date.now() + CRAWL_BUDGET_MS`; depois as 3 medições do PageSpeed em paralelo. `runSeoAuditAction` e `runScheduledSeoAudits` não mudam o que gravam nas colunas. `maxDuration = 300` em `src/app/app/seo/page.tsx`, `src/app/app/seo/[id]/page.tsx` e `src/app/api/cron/seo/route.ts`. O cron mantém `limit = 3` (rodam em paralelo, cada um com o próprio prazo).
- [ ] **Step 4:** rodar `npx vitest run tests/unit/seo-audit.test.ts tests/unit/seo-audit-v2.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(seo): auditoria do site inteiro com desempenho (resultado v2)`.

---

### Task 8: resumo por IA com as regras novas

**Files:**

- Modify: `src/server/seo/ai-summary.ts`, `src/server/actions/seo.ts` (passa o `locale`)
- Test: `tests/unit/seo-ai.test.ts` (acrescentar)

**Interfaces:**

- Consumes: `SeoAuditResult`, `isSiteAudit`, `SITE_ISSUE_SEVERITY`.
- Produces: `generateSeoAiSummary(result: SeoAuditResult, context: SeoAiContext & { locale: Locale }): Promise<string>` (`Locale` de `@/i18n/config`).

- [ ] **Step 1: Testes falhando** (o teste existente já simula o modelo; inspecionar `system` e `prompt` enviados)
  - `o system traz as regras de escrita` — contém frases-chave das 5 regras: termos explicados em linguagem simples; observação não é causa; não prometer tráfego; estimativa chamada de estimativa; recomendações com problema, porquê e o que fazer.
  - `pede o idioma de quem pediu` — `locale: "de-DE"` → o prompt pede resposta em alemão; `en` → inglês; `pt-BR` → português do Brasil.
  - `v2 inclui o site` — o prompt contém `pagesAnalyzed`, a nota do site, os 10 tipos de problema mais frequentes (tipo, gravidade, quantas páginas) e, se houver, a nota de desempenho e o LCP de campo; com `partial: true`, avisa que a análise foi parcial.
  - `v1 continua funcionando` — resultado antigo gera prompt só com a página.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar.** `SYSTEM_PROMPT` reescrito com as regras do desenho (sem "português do Brasil" fixo). `maxOutputTokens: 900`, `AbortSignal.timeout(20_000)`.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** `feat(seo): resumo por IA com regras de escrita e dados do site`.

---

### Task 9: abas "Visão geral", "Páginas" e "Desempenho"

**Files:**

- Create: `src/app/app/seo/[id]/site-tabs.tsx`, `site-issues-list.tsx`, `site-pages-table.tsx`, `pagespeed-panel.tsx`
- Modify: `src/app/app/seo/[id]/page.tsx`, `src/messages/{pt-BR,de-DE,en}.json`
- Test: `tests/unit/seo-site-ui-i18n.test.tsx`

**Interfaces:**

- Consumes: `SeoAuditResult`, `isSiteAudit`, `SiteAuditResult`, `SiteIssue`, `PageSpeedResult`, `SITE_ISSUE_SEVERITY`.
- Produces: componentes de exibição (sem acesso a dados):

  ```ts
  SiteTabs({ siteId, active }: { siteId: string; active: "overview" | "pages" | "speed" })
  SiteIssuesList({ site }: { site: SiteAuditResult })          // agrupado por tipo, com nº de páginas, ordem por gravidade
  SitePagesTable({ site, filter }: { site: SiteAuditResult; filter?: SiteIssueType })
  PageSpeedPanel({ results }: { results: PageSpeedResult[] })
  ```

  Abas por `?tab=` no padrão de `src/app/app/base-conhecimento/page.tsx` (`overview` padrão, `pages`, `speed`). Mensagens novas em `supportSeo.seo`:
  - `tabs.{overview,pages,speed}`;
  - `site.{score,scoreHelp,pagesAnalyzed,partial,needsNewAudit,noIssues}` — `scoreHelp` = "Porcentagem das páginas analisadas sem problemas graves ou moderados.";
  - `issues.<cada SiteIssueType>.{title,help}`;
  - `pages.{colUrl,colStatus,colTitle,colWords,colIssues,filterAll,fetchFailed}`;
  - `speed.{score,lab,field,lcp,cls,inp,ttfb,noField,error.quota,error.timeout,error.failed}`.

- [ ] **Step 1: Testes falhando** (padrão de `tests/unit/support-seo-i18n.test.tsx`, renderizando em `de-DE` e `en`)
  - `SiteIssuesList traduz tipo e mostra quantas páginas` — 2 issues `missing-title` → título em alemão e "2".
  - `SitePagesTable filtra por tipo`.
  - `PageSpeedPanel mostra erro de cota traduzido e "sem dados de campo"`.
  - `todo SiteIssueType tem title e help nos três idiomas` — percorre `Object.keys(SITE_ISSUE_SEVERITY)`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar.** A "Visão geral" mantém o conteúdo atual (nota, verificações da página inicial, resumo por IA, monitoramento, histórico) e acrescenta o cartão do site (nota do site com `scoreHelp`, páginas analisadas, aviso de parcial, `SiteIssuesList`). Com auditoria v1, "Páginas" e "Desempenho" mostram `site.needsNewAudit`.
- [ ] **Step 4:** rodar `npx vitest run tests/unit/seo-site-ui-i18n.test.tsx tests/unit/i18n-base.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(seo): abas de páginas e desempenho na página do site`.

---

### Task 10: verificação final e PR

- [ ] `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build` → tudo verde.
- [ ] Teste manual no navegador (`npm run dev`, tenant local): cadastrar um site público pequeno, rodar a análise, conferir as três abas, gerar o resumo, abrir o PDF e a tela do portal (iguais a antes).
- [ ] Atualizar `docs/mapa/arquivos/19-seo.md` com os arquivos novos (seção curta).
- [ ] Commit `docs(seo): mapa do módulo com o rastreamento do site`; abrir PR para a `main` citando o desenho e este plano.
