# Notificações push e app instalável (PWA) — design

Data: 04/12/2026 · Item 2 do roteiro do Copiloto · Branch: `feat/push-pwa`

## Intenção e porquê

Hoje só duas pessoas usam o Orbit: o dono, que está no Brasil, e o padrasto dele, que é idoso, mora em Colônia, na Alemanha (fuso `Europe/Berlin`), e usa principalmente três computadores e, fora de casa, o celular. Os dois usam o sistema sozinhos, sem ninguém ao lado. Os avisos do Orbit só aparecem no sininho, e isso exige que o Orbit esteja aberto. A ideia é que **qualquer aviso importante chegue ao aparelho mesmo com o Orbit fechado**, sem acordar ninguém de madrugada, e que o Orbit possa ser instalado como app no computador e na tela inicial do celular.

Sucesso, do ponto de vista deles:

- o computador ou o celular apita quando uma tarefa vence, um cliente responde, um compromisso está chegando e assim por diante;
- cada pessoa recebe só os próprios avisos, no próprio fuso;
- ninguém é acordado à noite;
- cada um consegue ativar e testar sozinho.

## Objetivos

1. **Push para todo aviso que já vai ao sininho.** Toda linha nova em `notifications` vira também uma notificação push nos aparelhos inscritos daquele usuário. Os tipos de hoje são `task_due`, `invoice_overdue`, `lead_next_step`, `social_publish_due`, `social_approval_response`, `portal_estimate_response`, `portal_ticket_opened`, `portal_ticket_reply`, `invoice_recurring` e os que vierem depois.
2. **Lembrete de compromisso, que é novo.** Antes de cada evento de `calendar_events`, cria uma notificação do tipo `event_soon` (por exemplo "Reunião com X em 15 minutos") para quem criou o evento. Ela aparece no sininho e também vai como push.
3. **Horário de silêncio por pessoa.** Vai das 22h às 7h no fuso da pessoa (`profiles.time_zone`, já existente). O que surgir nesse intervalo fica no sininho na hora e o push é entregue a partir das 7h.
4. **Vários aparelhos por pessoa.** Uma inscrição por navegador ou aparelho. O padrasto pode ativar nos 3 computadores e no celular.
5. **App instalável.** Manifest com nome, ícones e cor, mais um service worker. É instalável no Chrome e no Edge (desktop e Android) e no iPhone pela opção "Adicionar à Tela de Início". No iPhone o push só funciona com o app instalado (iOS 16.4 ou mais novo).
6. **Autoatendimento.** Em Configurações → Notificações ficam os botões "Ativar notificações neste aparelho", "Desativar neste aparelho" e "Enviar notificação de teste", além da lista dos aparelhos ativos com a opção de remover cada um.

## Não-objetivos

- Uso offline e cache de dados do CRM no aparelho. São dados de clientes, ficariam desatualizados e expostos.
- Escolher quais tipos de aviso recebem push: nesta fase vale tudo ou nada por aparelho.
- Push para clientes do portal. É só para os usuários do app (`/app`).
- E-mail ou SMS como alternativa.
- Tradução da interface para o alemão, que é um item próprio do roteiro. Os textos novos ficam em português, que é o idioma atual da interface.
- Lembretes de compromisso para participantes. `calendar_events` não tem participantes, só `created_by`.

## Anti-objetivos (falha, mesmo que funcione)

- Apitar de madrugada no fuso da pessoa.
- Duplicar avisos: o mesmo aviso chegando duas vezes ao mesmo aparelho, ou o mesmo lembrete de evento criado duas vezes.
- Vazar conteúdo de um tenant para outro, ou entregar um aviso a um aparelho de outra pessoa.
- Deixar o servidor de produção sem os segredos e quebrar silenciosamente. Sem chaves VAPID, o push fica desligado e o sininho continua funcionando normalmente.
- Mostrar dados sensíveis na tela bloqueada além do título e de uma linha do aviso, que é o que o sininho já mostra.

## Restrições

- **Vercel no plano Hobby.** Os crons da Vercel só rodam uma vez por dia. O cron diário que já existe (`/api/cron/reminders` às 09:00 UTC) continua como está.
- **Agendador externo: cron-job.org (gratuito)**, escolhido pelo usuário. Ele chama a cada 10 minutos um endpoint novo, protegido por `CRON_SECRET` no header `Authorization: Bearer …`, no mesmo padrão de `src/app/api/cron/reminders/route.ts`. Quem cria a conta e configura o job é o usuário; o Claude não cria contas. A documentação traz o passo a passo.
- **Supabase com RLS e multi-tenant.** Toda tabela nova tem `tenant_id` e RLS. Os segredos (VAPID privada e service role) ficam só no servidor.
- **Ambiente de previews.** Os previews da Vercel usam o banco de produção. Um job de envio rodando num preview não pode disparar push real: o endpoint só envia se `VERCEL_ENV` for `production` ou se não houver `VERCEL_ENV` (ambiente local).
- **Regras do repositório.** Migrations sequenciais (a próxima é a `0074`), `dbError` para erros de banco, server actions revalidando auth e tenant, testes unitários, RLS e E2E conforme o AGENTS.md, e nada de `db:reset`.
- **Logs sem conteúdo.** Não registrar título nem corpo das notificações, nem o endpoint completo da inscrição (ele é um identificador do aparelho); no máximo o host do serviço de push.

## Abordagens consideradas

- **A) Envio imediato com fila de reserva (escolhida pelo usuário).** Quando uma notificação é criada, o push sai na hora. Se a pessoa estiver no horário de silêncio, ou se o envio falhar, o aviso fica na fila. O cron de 10 minutos entrega o que ficou esperando e cria os lembretes de compromisso. Vantagem: o aviso chega na hora e nada se perde. Custo: um pouco mais de código.
- **B) Tudo pela fila.** Toda notificação espera o próximo cron. É mais simples, mas um aviso pode atrasar até 10 minutos.
- **C) Serviço pronto (OneSignal, Firebase).** É mais uma conta, os dados passam por mais um fornecedor e não é necessário: o padrão Web Push com VAPID funciona direto com os navegadores.

## Decisões (do usuário)

- Abordagem A.
- Agendador cron-job.org a cada 10 minutos.
- Tudo que vai ao sininho também vira push, mais o lembrete de compromisso.
- Horário de silêncio das 22h às 7h no fuso de cada pessoa, com entrega a partir das 7h.
- Vários aparelhos por pessoa.
- Botões de ativar e testar nas Configurações.
- App instalável sem cache de dados.

## Desenho

### Dados (migration `0074_push.sql`)

- **`push_subscriptions`**
  - Colunas: `id`, `user_id` (ligado a `profiles`), `endpoint` (text, unique), `p256dh`, `auth`, `user_agent` (text curto, para a lista de aparelhos), `created_at`, `last_success_at`, `failure_count`.
  - RLS: o usuário lê e apaga só as próprias linhas (a criação e a reatribuição passam pela server action; ver Decisões de projeto).
  - Quem escreve `last_success_at` e `failure_count` é o servidor, com service role.
- **`push_queue`** (os avisos que esperam envio)
  - Colunas: `id`, `tenant_id`, `user_id`, `notification_id` (ligado a `notifications`, `on delete cascade`, unique), `send_after timestamptz`, `attempts int`, `last_error text` (só o código), `created_at`.
  - Só a service role acessa. Não há policy para `authenticated`.
- **`calendar_events.reminded_at timestamptz`**: marca o evento já lembrado e evita lembrete duplicado.
- **Alimentação da fila: trigger `after insert` em `notifications`.** O trigger insere em `push_queue` com `send_after = now()` (ou o fim do silêncio; ver "Horário de silêncio" abaixo). Assim nenhum dos lugares que já criam notificações precisa mudar, inclusive os que inserem por service role. Ele só enfileira, nunca envia: o envio é sempre do servidor Node.
- O trigger só enfileira se o usuário tiver ao menos uma inscrição. Usuário sem aparelho ativado não gera fila.

### Envio imediato

- **Ponto de entrada:** `createNotification` (`src/server/notifications.ts`). Depois do insert, ela agenda com `after()` do Next um envio imediato dos itens de fila daquele usuário cujo `send_after` já passou.
- **Inserts fora de `createNotification`:** os que não passam por ela ficam para o cron de 10 minutos, o que é aceitável.
- **Atraso possível:** isso garante o aviso imediato no caso comum sem bloquear a resposta. O que falhar ou não for disparado na hora sai no próximo cron, no máximo 10 minutos depois.
- **Função central `deliverDuePush(admin, { userId? })`:**
  1. Reivindica os itens vencidos com update condicional (`attempts` / lock por linha, por exemplo `select … for update skip locked` numa RPC). Assim o envio imediato e o cron nunca mandam o mesmo item duas vezes.
  2. Carrega as inscrições do usuário.
  3. Envia com `web-push` (biblioteca padrão de Node para Web Push e VAPID).
  4. Respostas 404 ou 410 do serviço de push apagam a inscrição. Outras falhas aumentam `failure_count`, e uma inscrição com 10 falhas seguidas é apagada.
  5. Em caso de sucesso, remove o item da fila. Uma falha temporária faz o item voltar com recuo (`send_after = now() + 10 min × tentativas`). Depois de 5 tentativas o item é descartado (o aviso continua no sininho).
- **Conteúdo do push:** `{ title, body (cortado em ~120 caracteres), url, tag: notification_id }`. O `tag` faz o navegador substituir em vez de duplicar.
- **Clique no aviso:** foca uma aba aberta do Orbit e navega para a `url` (só caminhos internos `/app/…`; qualquer outra coisa abre `/app`). Se não houver aba aberta, abre uma.

### Horário de silêncio

- **Regra fixa:** das 22h às 7h no `profiles.time_zone` da pessoa. Não é configurável nesta fase. Fica numa constante, para virar uma preferência depois.
- **No envio:** se a hora local estiver dentro do silêncio, o item não é enviado e tem `send_after` ajustado para as 7h locais seguintes. A conversão usa o helper com horário de verão corrigido de `src/lib/timezone.ts`.
- **O trigger não calcula fuso.** Ele sempre grava `now()`, e quem decide é o envio, em TypeScript, que já tem os helpers de fuso testados.

### Lembretes de compromisso

- **Seleção (no cron de 10 minutos):** eventos com `deleted_at is null`, `reminded_at is null`, `created_by` não nulo e `start_at` entre agora e agora + 20 minutos.
- **Para cada um:**
  1. Marca `reminded_at` com update condicional (`where reminded_at is null`), o que evita duplicar.
  2. Cria a notificação `event_soon` para `created_by` pelo `createNotification`, com o título "{título do evento} em {N} minutos" (ou "começa agora") e a `url` da agenda, na data do evento.
- **Margem de tempo:** os 20 minutos cobrem o intervalo de 10 minutos do cron com folga. O aviso chega entre cerca de 10 e 20 minutos antes.
- **Evento já começado:** se o cron atrasar e o evento já tiver começado, não lembra (só lembra eventos com `start_at > now()`).
- **Horário de silêncio:** vale também aqui. Um lembrete de reunião às 6h50 fica no sininho e o push sai às 7h, mesmo atrasado. É aceitável porque reuniões nesse horário são raras e o comportamento é previsível.

### Endpoint do cron

- **`GET /api/cron/push`:**
  1. Autentica `Authorization: Bearer ${CRON_SECRET}` com `timingSafeEqual`, como o cron existente.
  2. Se `VERCEL_ENV` estiver definido e for diferente de `production`, responde `{ ok: true, skipped: "non_production" }` sem fazer nada.
  3. Executa `runEventReminders` e depois `deliverDuePush` para todos.
  4. Devolve só contagens (lembretes, enviados, adiados, falhas e inscrições removidas).
  5. Sem `VAPID_*` configuradas, roda os lembretes (que vão ao sininho) e pula o envio com `push: "disabled"`.

### App instalável

- **`src/app/manifest.ts`** (convenção do Next): nome "Orbit CRM", short_name "Orbit", `start_url: "/app"`, `display: "standalone"`, cores do tema e ícones 192 e 512 (mais o maskable). Os ícones são gerados a partir da marca atual do Orbit (o "O" azul da tela de login) e ficam em `public/icons/`.
- **`public/sw.js`, escrito à mão e sem biblioteca de PWA.** Trata `push` (mostra a notificação), `notificationclick` (foca ou abre a aba na URL interna) e `pushsubscriptionchange` (reinscreve e manda para o servidor). Não faz cache de páginas nem de dados.
- **Registro do service worker:** feito por um componente cliente no layout de `/app`, só em produção e local, nunca no portal.
- **Instalação no iPhone:** a página de Configurações mostra uma explicação curta de como instalar (Compartilhar → Adicionar à Tela de Início) quando detecta iOS fora do modo standalone.

### Tela: Configurações → aba "Notificações"

```
Notificações neste aparelho
[ Ativar notificações neste aparelho ]       (ou: Ativado ✓  [Desativar neste aparelho])
[ Enviar notificação de teste ]
Silêncio: 22h–7h no seu fuso (America/Sao_Paulo). Avisos desse horário chegam às 7h.

Seus aparelhos
• Chrome · Windows — ativado em 04/12/2026      [Remover]
• Safari · iPhone — ativado em 05/12/2026       [Remover]
```

- **Ativar:** pede a permissão do navegador e salva a inscrição pela server action `subscribePushAction`, que valida a forma do JSON e o tamanho máximo, revalida usuário e tenant e faz upsert por `endpoint`.
- **Permissão negada:** explica como liberar no navegador.
- **Teste:** chama `sendTestPushAction`, que envia direto para as inscrições do próprio usuário, ignora o silêncio (o teste foi pedido) e não grava em `notifications`. O limite é de alguns envios por minuto.
- **Navegador sem suporte ou VAPID não configurada:** mostra uma mensagem simples no lugar dos botões.
- **Legibilidade:** a aba segue o padrão visual atual. Botões grandes e textos curtos, pensando no padrasto.

### Variáveis de ambiente (novas)

- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (só no servidor) e `VAPID_SUBJECT` (por exemplo `mailto:` do suporte; usar `SUPPORT_EMAIL` se existir).
- **Geração das chaves:** uma única vez, com `npx web-push generate-vapid-keys`. Vão na Vercel e no `.env.local`. O Claude não manipula segredos de produção: a documentação explica, e o usuário cola os valores.
- `CRON_SECRET` já existe e é o mesmo segredo usado no cron-job.org.

### Documentação

- **AGENTS.md:** seção sobre o push (tabelas, endpoint, variáveis, regra de preview e horário de silêncio).
- **`docs/checklist-producao.md`:**
  1. Gerar as chaves VAPID e configurá-las na Vercel.
  2. Criar a conta no cron-job.org e um job `GET https://<domínio>/api/cron/push` a cada 10 minutos, com o header `Authorization: Bearer <CRON_SECRET>` e alerta de falha por e-mail ligado.
  3. Em cada aparelho: instalar o app (obrigatório no iPhone), ativar as notificações e enviar o teste.

### Testes

- **Unitários:**
  - horário de silêncio em São Paulo e em Berlim, inclusive na troca de horário;
  - seleção e deduplicação dos lembretes;
  - `deliverDuePush`, com `web-push` mockado: sucesso, 410 que remove a inscrição, falha temporária com recuo, descarte após 5 tentativas e reivindicação concorrente sem envio duplicado;
  - autenticação do endpoint e skip fora de produção;
  - validação das server actions;
  - URL do clique limitada a `/app/`.
- **RLS:** um usuário não lê nem apaga a inscrição de outro, nem de outro tenant. `authenticated` não acessa `push_queue`. O trigger enfileira só quando há inscrição.
- **E2E (Supabase local):** a aba Notificações aparece, e o manifest e o `sw.js` são servidos. A permissão de push não é automatizada.
- **Navegador (controller):**
  - o manifest é válido e o app é instalável no Chrome;
  - ativar, testar e receber num navegador real, se o ambiente permitir;
  - se não permitir, isso fica declarado como não verificado.

## Decisões de projeto (tomadas pelo Claude; o usuário pode corrigir)

- **Inscrição por pessoa, não por empresa.** `push_subscriptions` não tem `tenant_id`; a chave é o `user_id`. Se uma pessoa participar de duas empresas, os avisos das duas chegam aos aparelhos dela, porque é a mesma pessoa e ela já vê as duas no sininho. As RLS ficam em `user_id = auth.uid()`. A `push_queue` mantém o `tenant_id` só para auditoria.
- **Aparelho compartilhado.** Se outra pessoa entrar no mesmo navegador e ativar as notificações, a inscrição daquele `endpoint` passa para quem ativou por último. Isso acontece pela server action com service role, que confere o usuário da sessão. No logout, o cliente remove a inscrição do aparelho (com `unsubscribe` no navegador e a action de remover). Assim ninguém recebe avisos de outra pessoa.
- **Compromisso remarcado.** Um trigger em `calendar_events` zera `reminded_at` quando `start_at` muda, e o evento remarcado ganha um novo lembrete. Um lembrete que já foi para o sininho não é cancelado se o evento for apagado ou remarcado. Isso é aceitável porque é raro e o aviso continua levando à agenda.
- **Teste sem chaves VAPID.** Sem as chaves, o botão de teste não aparece. Aparece a mensagem "Notificações indisponíveis no momento".
- **Chave pública VAPID lida no servidor em tempo de execução.** O servidor lê a chave e a passa como prop para a aba de Configurações. Ela não depende de `NEXT_PUBLIC_*`, que é fixado no build. Assim, configurar a chave na Vercel não exige um novo deploy. A variável passa a se chamar `VAPID_PUBLIC_KEY`, sem o prefixo `NEXT_PUBLIC_`.

## O que fica para quem constrói

- A forma exata da reivindicação na fila: uma RPC com `for update skip locked` ou um update condicional por id. Precisa ser à prova de corrida entre o `after()` e o cron.
- O desenho dos ícones a partir da marca atual, e a cor do tema conforme `globals.css`.
- A detecção amigável do navegador para a lista de aparelhos.
- O texto exato das mensagens de ajuda, curto e em português.
- O limite de envio do teste.
