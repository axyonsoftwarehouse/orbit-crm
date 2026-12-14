# AGENTS.md

## Projeto

Orbit CRM — CRM SaaS multi-tenant em Next.js 15 (App Router) + Supabase
(Postgres, Auth, Storage, RLS). Todo dado é isolado por `tenant_id` via RLS.

## Comandos

Antes de concluir qualquer alteração, rode (todos precisam passar):

```bash
npm run format:check   # Prettier
npm run lint           # ESLint
npm run typecheck      # tsc --noEmit
npm test               # Vitest (unitários)
npm run docs:check     # caminhos citados em AGENTS.md e docs/adr/
npm run build          # next build
```

Outros:

```bash
npm run dev            # servidor de desenvolvimento
npm run test:watch     # Vitest em watch
npm run test:rls       # isolamento RLS (usa as variáveis NEXT_PUBLIC_SUPABASE_*; ver "Testes")
npm run test:e2e       # Playwright
npm run format         # Prettier --write
```

Banco (Supabase CLI):

```bash
npm run db:start       # Supabase local
npm run db:reset       # recria o banco local + migrations + seed
npm run db:types       # regenera src/lib/database.types.ts a partir do remoto
npx supabase db push --linked --yes   # aplica migrations no projeto remoto
npx supabase migration list --linked  # confere local x remoto
```

## Fluxo de trabalho

- Branch por tarefa; PR para `main` (o CI exige format/lint/typecheck/test/build).
- Mensagens de commit no padrão `tipo: descrição` (ex.: `feat:`, `fix(security):`, `docs:`), em português.
- **Nunca** use `git add .` / `git add -A` — adicione arquivos explicitamente.
- Migrations são SQL em `supabase/migrations/` com numeração sequencial; **não** edite migrations já aplicadas, crie uma nova.

## Variáveis de ambiente

Definidas em `.env.local` (não versionado) e na Vercel:

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; ignora RLS)
- `NEXT_PUBLIC_SITE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `SUPER_ADMIN_EMAILS`, `CRON_SECRET`,
  `SUPPORT_EMAIL` (opcional; contato de upgrade mostrado a owner/admin quando um limite do plano é atingido),
  `PAGESPEED_API_KEY` (opcional; sem ela o PageSpeed Insights da análise SEO roda com cota anônima baixa)
- `OPENROUTER_API_KEY` (server-only; sem ela a IA fica desligada), `OPENROUTER_MODEL`
  (padrão `anthropic/claude-haiku-5.5`), `OPENROUTER_ASSISTANT_MODEL` (padrão
  `anthropic/claude-opus-5.5`) e `OPENROUTER_BRIEFING_MODEL` (padrão
  `deepseek/deepseek-v4.1-flash-1017`). Toda chamada de IA passa por `getChatModel()` em
  `src/server/ai/model.ts`, que força provedores sem retenção de dados.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (server-only) e `VAPID_SUBJECT` (formato
  `mailto:...`; obrigatório se `SUPPORT_EMAIL` não estiver definida, que serve de
  padrão): chaves do Web Push; sem as três (ou o e-mail de suporte) o push fica desligado
  sem erro e os avisos seguem só no sininho. Geradas uma vez com
  `npx web-push generate-vapid-keys`.
- `ASSISTANT_TENANT_ENABLED` (flag global do assistente do tenant; padrão `false`; o flag
  por tenant fica em `assistant_settings`)
- `EASYPROSPECT_TENANT_ID` e `EASYPROSPECT_WEBHOOK_SECRET` (integração Easy Prospect; sem os
  dois, `POST /api/integrations/easyprospect` responde 503). Ver `docs/integracao-easyprospect.md`.

## Copiloto (assistente de conversa)

- Página `/app/assistente` (lista de conversas + chat) e rota de streaming
  `/api/ai/assistente`. Só aparece com `ASSISTANT_TENANT_ENABLED` **e**
  `assistant_settings.enabled` **e** `assistant_settings.chat_enabled`; desligado → 404.
- O histórico fica em `assistant_threads` / `assistant_messages`; os cartões de
  confirmação (ações que gravam dados) são resolvidos via `assistant_tool_calls`
  (pendente → feito/descartado), o que impede executar duas vezes.
- Teto mensal em `assistant_settings.monthly_budget_usd` (padrão US$ 30; aviso a 80%,
  bloqueio a 100%), somado a partir de `assistant_usage` (`assistant_month_cost`).
- Preferências por pessoa em `profiles` (`locale`, `time_zone`, `assistant_text_scale`),
  editáveis na aba Perfil de Configurações.
- Voz usa a Web Speech API do navegador: no Chrome/Edge o áudio é enviado ao
  Google/Microsoft para transcrição (o Orbit não grava áudio).
- E2E (`tests/e2e/copilot.spec.ts`) só roda contra o Supabase **local** (pula se
  `NEXT_PUBLIC_SUPABASE_URL` não for `127.0.0.1`/`localhost`); exporte as variáveis do
  `npx supabase status -o env`, `ASSISTANT_TENANT_ENABLED=true` e `OPENROUTER_API_KEY=`
  vazio antes de `npm run test:e2e`.

## Notificações push (app instalável)

- Todo aviso do sininho (`notifications`) também vira push nos aparelhos da pessoa,
  mais o lembrete de compromisso (`event_soon`, só para quem criou o evento, de 0 a
  20 min antes do `start_at`). O app é instalável (`src/app/manifest.ts`,
  `public/sw.js`, sem cache de dados); no iPhone o push só funciona com o app
  instalado (Compartilhar → Adicionar à Tela de Início).
- Tabelas: `push_subscriptions` (uma por navegador/aparelho, por `user_id`; RLS só
  do próprio usuário) e `push_queue` (itens esperando envio; só service role).
  `calendar_events.reminded_at` evita lembrete duplicado (um trigger zera quando o
  `start_at` muda). Um trigger `after insert` em `notifications` só enfileira (e só
  se a pessoa tem inscrição); quem envia é sempre o Node, via `web-push`.
- Envio: `createNotification` dispara o envio imediato com `after()`; o que ficar
  para trás sai no cron. A reivindicação dos itens é a RPC `claim_push_queue`
  (`for update skip locked`), então o imediato e o cron nunca mandam o mesmo item
  duas vezes. Falha temporária recua 10 min × tentativas; após 5 tentativas o item é
  descartado (o aviso continua no sininho). 404/410 apaga a inscrição na hora, e 10
  falhas seguidas também.
- **Silêncio das 22h às 7h** no `profiles.time_zone` de cada pessoa
  (`QUIET_HOURS`): o aviso fica no sininho e o push sai às 7h locais.
- **Cron**: `GET /api/cron/push` (`Authorization: Bearer CRON_SECRET`) cria os
  lembretes de compromisso e entrega a fila. Como a Vercel Hobby só tem cron diário,
  quem chama é o **cron-job.org, a cada 10 minutos**.
- Aparelho compartilhado: quem ativar por último num navegador fica com a inscrição
  daquele `endpoint`; no logout o cliente remove a inscrição.
- **Previews usam o banco de produção**: `/api/cron/push` não faz nada se
  `VERCEL_ENV` estiver definido e for diferente de `production`. **Não** ative nem
  teste push a partir de um Preview com usuários reais.
- Logs nunca incluem título, corpo ou endpoint completo.
- E2E (`tests/e2e/push.spec.ts`): só roda contra o Supabase **local**; exporte
  `VAPID_PUBLIC_KEY=` e `VAPID_PRIVATE_KEY=` vazias para a aba mostrar
  "Notificações indisponíveis no momento.".

## Tradução (i18n)

- Idiomas suportados: `pt-BR` (padrão e referência), `de-DE` (tratamento "Sie") e `en`,
  sem prefixo de idioma na URL (`next-intl` 4 em `src/i18n/request.ts`).
- Ordem de resolução: (1) `profiles.locale` se houver sessão; (2) cookie `orbit_locale`
  sem sessão; (3) `Accept-Language` (`de*` → `de-DE`, `pt*` → `pt-BR`, resto → `en`);
  (4) `pt-BR`.
- Mensagens ficam em `src/messages/{pt-BR,de-DE,en}.json`, com chaves em inglês
  agrupadas por área (`common`, `nav`, `home`, `leads`, `clients`, `calendar`, `tasks`,
  `copilot`, `settings`, `auth`, `notifications`, `validation`, `status`).
  **Regra de paridade:** os três arquivos precisam ter exatamente as mesmas chaves e
  nenhuma string vazia (verificado por `tests/unit/i18n-base.test.ts`).
- Para adicionar texto: crie a chave nos três arquivos e use `getTranslations`
  (servidor) ou `useTranslations` (cliente). Datas, horas e valores usam `formatDate`,
  `formatDateTime` e `formatMoney` com `locale` e `timeZone` do perfil.
- Para traduzir um módulo novo: adicione um namespace dedicado nos três JSONs, aplique
  `zodErrorMap(locale)` nas server actions, use `statusLabel(t, ...)` para selos de
  status e crie um teste unitário renderizando em `de-DE`/`en`.
- Avisos internos (`createNotification`) e e-mails internos (`sendTenantEmail` com
  `locale`) são renderizados no idioma do destinatário (`getRecipientLocale` +
  `translatorFor`); modelos personalizados do tenant continuam valendo como gravados.
- Dados criados pelo usuário (etapas do funil, origens, categorias, tags) não são
  traduzidos automaticamente.
- E2E (`tests/e2e/i18n.spec.ts`): só roda contra o Supabase **local** (mesmo guard do
  `tests/e2e/copilot.spec.ts`).

## Arquitetura e regras

Decisões de arquitetura ficam em `docs/adr/` — uma por arquivo, com o teste que a mantém verdadeira. Leia as que tocam a área antes de mudá-la.

- **Server actions** em `src/server/actions/` — revalidam autorização e o tenant a cada chamada; nunca confie em IDs vindos do cliente.
- **Queries** em `src/server/queries/` e helpers em `src/server/` (`email`, `notifications`, `reminders`, `plan-limits`).
- **Auth/tenant**: `src/lib/auth.ts` (`getUser`, `getMemberships`, `requireSuperAdmin`), `src/lib/tenant.ts` (`getActiveMembership`). Papéis: `owner` > `admin` > `member`.
- **Supabase**: `src/lib/supabase/server.ts` (SSR), `src/lib/supabase/admin.ts` (service role, só em fluxos controlados), `src/middleware.ts` (sessão).
- **Portal do cliente** usa um `contacts.user_id` e políticas RLS específicas (`is_client_of_company`, `client_can_view_*`).
- Erros de banco: use `dbError(contexto, error, mensagem?)` de `src/lib/db-error.ts` (loga no servidor e devolve mensagem genérica).

## Testes

- Unitários em `tests/unit/`, RLS em `tests/rls/`, E2E em `tests/e2e/`.
- `tests/rls/isolation.test.ts` cria tenants/usuários descartáveis no banco
  apontado por `NEXT_PUBLIC_SUPABASE_URL` e limpa no `afterAll`. Prefira rodar
  contra o **Supabase local** (Docker), como o CI faz:

  ```bash
  npx supabase start
  eval "$(npx supabase status -o env | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)=')"
  NEXT_PUBLIC_SUPABASE_URL=$API_URL NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY \
    SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY npm run test:rls
  ```

  Variáveis já exportadas têm precedência sobre o `.env.local`. Sem elas, o
  teste lê o `.env.local` e roda contra o projeto **remoto** (produção).

- `tests/rls/copilot.test.ts` só roda contra um Supabase **local**
  (`NEXT_PUBLIC_SUPABASE_URL` começando com `http://127.0.0.1` ou
  `http://localhost`); com o `.env.local` (produção) ele se pula com o motivo.
  Para rodar de propósito contra o remoto, exporte `RLS_ALLOW_REMOTE=1`.

- O CI (`.github/workflows/ci.yml`) roda format/lint/typecheck/unit/build, mais o `docs:check`; o
  `.github/workflows/rls.yml` roda o `test:rls` contra um Supabase local no runner.

## CI/CD

- **CI** (`.github/workflows/ci.yml`): em PR e `main` roda format, lint,
  typecheck, unit e build.
- **RLS** (`.github/workflows/rls.yml`): em PR e `main` sobe um Supabase
  **local** no runner (`supabase start`: migrations + seed) e roda `test:rls`
  contra ele. Não usa secrets nem toca a produção.
- **Migrations** (`.github/workflows/migrate.yml`): no push para `main` que
  altere `supabase/migrations/**`, aplica `supabase db push` na **produção**.
- **Deploy**: a Vercel faz Preview por PR e Produção no `main` (integração Git).

### Secrets (Settings → Secrets and variables → Actions)

| Secret                  | Obrigatório | Uso                                            |
| ----------------------- | ----------- | ---------------------------------------------- |
| `SUPABASE_ACCESS_TOKEN` | sim         | token pessoal (supabase.com/dashboard/account) |
| `SUPABASE_DB_PASSWORD`  | sim         | senha do banco de produção                     |
| `SUPABASE_PROJECT_ID`   | sim         | ref do projeto de produção                     |

### Ambientes (plano Hobby: 2 projetos)

O plano Hobby permite 2 projetos e ambos já estão em uso, então **não há projeto
de testes nem de staging**. Decisões:

- **RLS no CI**: roda contra o Supabase **local** no próprio runner
  (`supabase start`), sem projeto na nuvem.
- **Previews da Vercel**: usam o banco de **produção**. Mitigação:
  - testar apenas através de um **tenant de preview** dedicado (e usuários
    próprios deste tenant), aproveitando o isolamento por `tenant_id`/RLS;
  - **não** rodar operações destrutivas (importações em massa, exclusões amplas)
    a partir de um Preview;
  - manter `NEXT_PUBLIC_DEMO_LOGIN` desligado.

### Produção com clientes pagantes

Antes do primeiro cliente pagante (e depois de mudanças de infraestrutura),
seguir [`docs/checklist-producao.md`](docs/checklist-producao.md): planos da
Vercel/Supabase, e-mail (Resend), variáveis, LGPD e o teste rápido pós-deploy.

### Setup inicial (uma vez)

1. Gerar um Personal Access Token e configurar `SUPABASE_ACCESS_TOKEN`,
   `SUPABASE_DB_PASSWORD` e `SUPABASE_PROJECT_ID` (habilita as migrations
   automáticas no `main`).
2. Proteção de branch em `main`: exigir PR e os checks
   `Format, lint, types, testes e build` e `Isolamento RLS`.
