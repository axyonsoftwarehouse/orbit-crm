import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { sanitizeSearchTerm } from "@/lib/search"

export const KB_LIMIT = 5

export type KbArticleHit = {
  id: string
  title: string
  excerpt: string | null
  content: string | null
}
export type KbFaqHit = { question: string; answer: string | null }

/** Artigos publicados e FAQs que contêm o termo (já saneado aqui). */
export async function searchKb(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  query: string,
): Promise<
  | { ok: true; articles: KbArticleHit[]; faqs: KbFaqHit[] }
  | { ok: false; error: { message: string } }
> {
  const term = sanitizeSearchTerm(query)
  if (term.length < 2) return { ok: true, articles: [], faqs: [] }
  const like = `%${term}%`
  const [articles, faqs] = await Promise.all([
    supabase
      .from("kb_articles")
      .select("id, title, excerpt, content")
      .eq("tenant_id", tenantId)
      .eq("is_published", true)
      .is("deleted_at", null)
      .or(`title.ilike.${like},content.ilike.${like}`)
      .limit(KB_LIMIT),
    supabase
      .from("faqs")
      .select("question, answer")
      .eq("tenant_id", tenantId)
      .eq("is_published", true)
      .or(`question.ilike.${like},answer.ilike.${like}`)
      .limit(KB_LIMIT),
  ])
  if (articles.error) return { ok: false, error: articles.error }
  if (faqs.error) return { ok: false, error: faqs.error }
  return { ok: true, articles: articles.data ?? [], faqs: faqs.data ?? [] }
}
