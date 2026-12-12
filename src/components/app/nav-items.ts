import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Clock,
  FileSignature,
  FileText,
  FolderKanban,
  History,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  Mail,
  MessageSquare,
  Package,
  Receipt,
  Search,
  Settings,
  Sparkles,
  Target,
  Trophy,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react"

/** `key` é a chave em `nav.items.*` das mensagens (o texto não fica aqui). */
export type NavItem = { key: string; href: string; icon: LucideIcon }

export const NAV_ITEMS: NavItem[] = [
  { key: "overview", href: "/app", icon: LayoutDashboard },
  { key: "clients", href: "/app/clientes", icon: Users },
  { key: "leads", href: "/app/leads", icon: Target },
  { key: "seo", href: "/app/seo", icon: Search },
  { key: "social", href: "/app/social", icon: MessageSquare },
  { key: "campaigns", href: "/app/campanhas", icon: Mail },
  { key: "automations", href: "/app/automacoes", icon: Sparkles },
  { key: "projects", href: "/app/projetos", icon: FolderKanban },
  { key: "tasks", href: "/app/tarefas", icon: ListChecks },
  { key: "timesheet", href: "/app/timesheet", icon: Clock },
  { key: "calendar", href: "/app/calendario", icon: CalendarDays },
  { key: "estimates", href: "/app/orcamentos", icon: FileText },
  { key: "invoices", href: "/app/faturas", icon: Receipt },
  { key: "items", href: "/app/itens", icon: Package },
  { key: "expenses", href: "/app/despesas", icon: Wallet },
  { key: "contracts", href: "/app/contratos", icon: FileSignature },
  { key: "reports", href: "/app/relatorios", icon: BarChart3 },
  { key: "activities", href: "/app/atividades", icon: History },
  { key: "goals", href: "/app/metas", icon: Trophy },
  { key: "tickets", href: "/app/tickets", icon: LifeBuoy },
  {
    key: "knowledge",
    href: "/app/base-conhecimento",
    icon: BookOpen,
  },
  { key: "settings", href: "/app/configuracoes", icon: Settings },
]

/** Item do Copiloto: só aparece quando o gate do tenant está ligado. */
export const ASSISTANT_NAV_ITEM: NavItem = {
  key: "assistant",
  href: "/app/assistente",
  icon: Sparkles,
}

/** Itens do menu: o Assistente entra logo após a Visão geral, se ligado. */
export function visibleNavItems(options: {
  copilotEnabled: boolean
}): NavItem[] {
  if (!options.copilotEnabled) return NAV_ITEMS
  const [first, ...rest] = NAV_ITEMS
  return [first, ASSISTANT_NAV_ITEM, ...rest]
}

/**
 * Atalhos "Novo …": levam à lista, onde fica o botão de criar. `key` indexa
 * `nav.new.*` (rótulo do menu) e `nav.commands.*` (comando da busca).
 */
export const NEW_ITEMS = [
  { href: "/app/clientes", key: "client" },
  { href: "/app/leads", key: "lead" },
  { href: "/app/projetos", key: "project" },
  { href: "/app/tarefas", key: "task" },
  { href: "/app/orcamentos", key: "estimate" },
  { href: "/app/faturas", key: "invoice" },
  { href: "/app/itens", key: "item" },
  { href: "/app/tickets", key: "ticket" },
] as const
