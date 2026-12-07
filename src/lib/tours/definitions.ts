export type TourId =
  | "dashboard"
  | "leads"
  | "clients"
  | "projects"
  | "invoices"
  | "social"
  | "campaigns"
  | "assistant"
  | "general"

export type TourStepDef = {
  /** Chave dentro de `tours.steps.<key>` */
  key: string
  /** Seletor CSS opcional; sem seletor (ou se o elemento não existir), abre centralizado. */
  selector?: string
  side?: "top" | "bottom" | "left" | "right"
}

export function resolveTourId(pathname: string): TourId {
  if (pathname === "/app" || pathname === "/app/") return "dashboard"
  if (pathname.startsWith("/app/leads")) return "leads"
  if (pathname.startsWith("/app/clientes")) return "clients"
  if (pathname.startsWith("/app/projetos")) return "projects"
  if (pathname.startsWith("/app/faturas")) return "invoices"
  if (pathname.startsWith("/app/social")) return "social"
  if (pathname.startsWith("/app/campanhas")) return "campaigns"
  if (pathname.startsWith("/app/assistente")) return "assistant"
  return "general"
}

const SHELL_STEPS: TourStepDef[] = [
  { key: "sidebar", selector: '[data-tour="sidebar-nav"]', side: "right" },
  { key: "search", selector: '[data-tour="command-search"]', side: "bottom" },
  { key: "newMenu", selector: '[data-tour="new-menu"]', side: "bottom" },
  {
    key: "notifications",
    selector: '[data-tour="notifications-bell"]',
    side: "bottom",
  },
]

const PAGE_STEPS: Record<TourId, TourStepDef[]> = {
  dashboard: [
    { key: "dashboardWelcome" },
    {
      key: "dashboardStats",
      selector: '[data-tour="dashboard-stats"]',
      side: "bottom",
    },
    {
      key: "dashboardFinance",
      selector: '[data-tour="dashboard-finance"]',
      side: "top",
    },
    ...SHELL_STEPS,
    {
      key: "tourButton",
      selector: '[data-tour="tour-trigger"]',
      side: "bottom",
    },
  ],
  leads: [
    {
      key: "leadsIntro",
      selector: '[data-tour="leads-header"]',
      side: "bottom",
    },
    { key: "leadsView", selector: '[data-tour="leads-view"]', side: "bottom" },
    ...SHELL_STEPS.slice(0, 2),
  ],
  clients: [
    {
      key: "clientsIntro",
      selector: '[data-tour="clients-header"]',
      side: "bottom",
    },
    ...SHELL_STEPS.slice(0, 2),
  ],
  projects: [
    {
      key: "projectsIntro",
      selector: '[data-tour="projects-header"]',
      side: "bottom",
    },
    ...SHELL_STEPS.slice(0, 2),
  ],
  invoices: [
    {
      key: "invoicesIntro",
      selector: '[data-tour="invoices-header"]',
      side: "bottom",
    },
    ...SHELL_STEPS.slice(0, 2),
  ],
  social: [
    {
      key: "socialIntro",
      selector: '[data-tour="social-header"]',
      side: "bottom",
    },
    ...SHELL_STEPS.slice(0, 2),
  ],
  campaigns: [
    {
      key: "campaignsIntro",
      selector: '[data-tour="campaigns-header"]',
      side: "bottom",
    },
    ...SHELL_STEPS.slice(0, 2),
  ],
  assistant: [
    {
      key: "assistantIntro",
      selector: '[data-tour="assistant-header"]',
      side: "bottom",
    },
    ...SHELL_STEPS.slice(0, 2),
  ],
  general: [
    { key: "generalWelcome" },
    ...SHELL_STEPS,
    {
      key: "tourButton",
      selector: '[data-tour="tour-trigger"]',
      side: "bottom",
    },
  ],
}

export function getTourSteps(pathname: string): TourStepDef[] {
  return PAGE_STEPS[resolveTourId(pathname)]
}
