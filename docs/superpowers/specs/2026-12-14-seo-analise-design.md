# Análise de SEO dos sites do CRM: desenho

Data: 14/12/2026 · Estado: rascunho para aprovação

## Por que

Hoje o Orbit tem um só projeto em andamento, e o site dele está cadastrado no
módulo de SEO (`/app/seo`). A auditoria atual olha **uma página**, com cerca
de 26 verificações técnicas, uma nota e um resumo por IA. Isso não responde ao
que o usuário quer saber sobre o site:

- se as palavras-chave das páginas estão adequadas ao que as pessoas buscam;
- quem é a concorrência e como ela está se saindo;
- os problemas que só aparecem olhando o site inteiro, e o desempenho real
  da página.

As ideias vêm do projeto open-seo (MIT), mas o código não é copiado como
está: a stack é outra (Vite/Cloudflare/Drizzle). Aproveitamos as verificações,
a forma de cruzar páginas e as regras de escrita das skills.

## Objetivos

1. **Auditoria do site inteiro**: percorrer até 50 páginas do mesmo site e
   cruzar os resultados.
2. **Desempenho medido**: Core Web Vitals pela API do PageSpeed Insights.
3. **Palavras-chave reais**: buscas, impressões, cliques e posição média do
   Google Search Console, mais uma leitura da IA sobre a adequação das páginas.
4. **Concorrência**: descobrir quem aparece nas mesmas buscas, auditar a
   página principal dos concorrentes com a auditoria que já existe e comparar.
5. **Resumo por IA mais honesto**, com as regras da seção "Regras de escrita".

## Fora do escopo

- Relatório público, gratuito ou formulário para terceiros.
- DataForSEO ou qualquer serviço pago de dados de SEO.
- Volume de buscas, posição exata no Google para concorrentes e backlinks.
- Google Analytics, SEO local e visibilidade em IAs.
- Mudanças no portal do cliente: as telas novas são só da equipe. O portal
  continua mostrando o que mostra hoje.

## O que seria um fracasso (mesmo funcionando)

- Números inventados: previsão de tráfego, volume estimado apresentado como
  medido, ou "aparece na busca" apresentado como "posição no Google".
- Custo que surpreende: cada análise precisa dizer antes quanto pode custar
  e respeitar o teto mensal de IA do tenant.
- Falso alarme em massa: um site feito em JavaScript acusado de "conteúdo
  raso" em todas as páginas.
- Usar o Orbit como robô contra sites de terceiros (busca sem limite,
  rastreamento agressivo).

## Restrições

- Custo mínimo: só serviços gratuitos (Search Console, PageSpeed Insights) e
  IA pelo OpenRouter, já em uso, contando no teto mensal
  (`assistant_settings.monthly_budget_usd`, `checkAiBudget`/`recordAiUsage`,
  `purpose = "seo"`).
- Vercel (Hobby, região `gru1`): função com até 300 s; o cron da Vercel é
  diário (`/api/cron/seo` às 09:30).
- Multi-tenant com RLS: tabelas novas com `tenant_id`, RLS e testes em
  `tests/rls/`.
- Tradução: textos novos nos três idiomas (pt-BR, de-DE, en), com paridade de
  chaves; resultados da IA no idioma do perfil de quem pede.
- Busca de páginas só pelo `fetch-page.ts` atual, que já barra IPs privados,
  limita tamanho, redirecionamentos e tempo.

## Caminhos considerados

| Caminho                                                      | Como                                                                                          | Prós                                                                                  | Contras                                                                                        |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **A. Search Console + IA com busca** (escolhido)             | Palavras-chave do Search Console; concorrentes por IA com a ferramenta de busca do OpenRouter | Dados reais do próprio site, de graça; concorrência por centavos; sem fornecedor novo | Concorrência vem de um índice de busca que não é o do Google; sem volume de buscas             |
| B. Só IA com busca                                           | A IA infere palavras-chave e concorrentes                                                     | Uma integração só                                                                     | Palavras-chave adivinhadas, sem dado real                                                      |
| C. API de resultados do Google (plano gratuito de terceiros) | Posições reais do Google                                                                      | Posição exata                                                                         | Fornecedor e chave a mais; planos gratuitos mudam; a API oficial do Google fecha em 01/01/2027 |

O usuário escolheu **A** em 14/12/2026. O site dele já está no Search Console.

## Como funciona

### Etapa 1: auditoria do site inteiro, desempenho e resumo

**Rastreamento.** Parte da URL cadastrada. Descobre páginas pelo
`sitemap.xml` (incluindo índice de sitemaps) e pelos links internos, em
largura, só no mesmo host. Respeita o `robots.txt` para o user agent do Orbit.
Limites: **50 páginas**, 4 em paralelo, e um orçamento de tempo que encerra o
rastreamento antes do limite da função, marcando o resultado como parcial.

**Verificações por página** (além das 26 atuais, que seguem valendo na página
principal):

- título ausente, curto (< 10) ou longo (> 60 caracteres);
- meta description ausente, curta (< 70) ou longa (> 160);
- H1 ausente ou repetido, e salto na ordem dos títulos (H1 → H3);
- conteúdo raso (< 150 palavras) em página indexável;
- imagens sem texto alternativo;
- `noindex`; canonical apontando para outra URL; conflito entre o canonical
  do HTML e o do cabeçalho `Link`;
- resposta lenta (> 1,5 s); erro 4xx/5xx;
- página funda (5 ou mais cliques a partir da inicial);
- **página que depende de JavaScript**: quando o HTML inicial é só a casca do
  app, a página recebe esse aviso e **não** recebe "conteúdo raso" nem "sem
  H1".

**Verificações entre páginas**:

- título, meta description e conteúdo duplicados (ignorando páginas com
  `noindex` ou canonical para outra URL);
- links internos quebrados;
- páginas órfãs (no sitemap, sem nenhum link interno apontando);
- cadeias e loops de redirecionamento.

**Desempenho.** PageSpeed Insights (estratégia celular) na página principal e
em até mais 2 páginas escolhidas pela profundidade (as mais rasas). Mostra a
nota de desempenho, LCP, CLS, INP e TTFB, quando o Google devolve dados de
campo (usuários reais) separados dos de laboratório. Funciona sem chave em
volume baixo; com `PAGESPEED_API_KEY` o limite sobe (cerca de 25 mil por dia,
conforme a documentação pública).

**Nota.** A nota atual (0–100, ponderada por gravidade) continua existindo
para a página principal. O site inteiro ganha um resumo de contagem por tipo
de problema e quantas páginas cada um afeta. A forma exata de uma nota do site
fica com quem implementa, desde que seja explicável em uma frase na tela.

**Resumo por IA.** O prompt de `src/server/seo/ai-summary.ts` passa a seguir as
"Regras de escrita" abaixo e a receber os problemas do site inteiro, não só da
página principal. Continua sob demanda (botão), no idioma de quem pede.

### Etapa 2: Search Console e adequação das palavras-chave

**Conexão.** Uma **conta de serviço do Google** da plataforma
(`GOOGLE_SERVICE_ACCOUNT_JSON`, só no servidor). Cada tenant adiciona o e-mail
dessa conta como usuário (permissão restrita basta) da propriedade no Search
Console e informa no cadastro do site o identificador da propriedade
(`sc-domain:exemplo.com` ou `https://exemplo.com/`). A tela mostra o e-mail a
adicionar e um botão "Testar conexão". Sem a variável, a aba aparece com
"Search Console indisponível no momento" e nada quebra.

**Prova de que o site é do tenant (decidido pelo usuário em 14/12/2026).**
Como a conta de serviço é uma só para a plataforma, qualquer tenant poderia
digitar a propriedade de outro e ler os dados dela; o RLS não impede, porque
a leitura é feita pela conta de serviço. Por isso, antes de qualquer leitura:

1. O Orbit gera um código aleatório por site (guardado no banco, visível só
   para o tenant) e mostra a tag
   `<meta name="orbit-verification" content="CÓDIGO">` para colocar na página
   inicial.
2. "Verificar" busca a página inicial pelo `fetch-page.ts` e confere a tag.
   Só com a tag presente o site fica marcado como verificado (com data).
3. A propriedade informada precisa ter o mesmo domínio do site cadastrado:
   `sc-domain:` igual ao domínio registrável do host, ou prefixo de URL com o
   mesmo host.
4. Toda leitura do Search Console (tela, cron e IA) confere, no servidor, que o
   site está verificado e que a propriedade bate com o host; senão, não lê.
5. Trocar a URL do site ou a propriedade desfaz a verificação. O cron
   semanal confere a tag de novo e desfaz a verificação se ela tiver sumido,
   avisando no sininho.

Login com o Google (OAuth por pessoa) foi considerado e deixado de lado por
dar mais trabalho de configuração; continua sendo o plano B se a conta de
serviço não puder ser adicionada à propriedade.

_Risco conhecido:_ há relatos de que o Search Console recusa adicionar uma
conta de serviço em propriedades do tipo prefixo de URL. O **primeiro passo da
implementação** é confirmar isso com a propriedade real. Se falhar, o plano B
é OAuth com a conta Google do usuário (app em produção, não verificado, uso
interno), decidido com o usuário antes de seguir.

**Dados.** Últimos 28 dias contra os 28 anteriores: buscas e páginas, com
impressões, cliques, CTR e posição média. Ficam guardados em instantâneos para
mostrar a evolução; o cron de SEO atualiza uma vez por semana e o usuário pode
atualizar na hora.

**Oportunidades (regras fixas, sem IA):**

- buscas com muitas impressões e posição entre 5 e 20 (perto da primeira
  página);
- buscas com posição boa e CTR baixo (o título ou a descrição não convencem);
- páginas do site que não aparecem em nenhuma busca;
- várias páginas disputando a mesma busca.

**Leitura da IA (sob demanda).** Recebe, por página, título, meta description,
H1 e um trecho do texto, mais as buscas reais do Search Console, e responde:
quais páginas miram buscas que ninguém faz, quais buscas reais não têm página
que as responda, e sugestões de título e descrição. Se o Search Console não
tiver dados suficientes, a IA diz isso e trabalha só com o conteúdo das
páginas, marcando as palavras-chave como inferidas.

### Etapa 3: concorrência

1. **Descobrir.** A IA recebe o que o site faz (do conteúdo e, se houver, do
   Search Console) e as principais buscas, e usa a ferramenta de busca na web
   do OpenRouter (`openrouter:web_search`) em até **8 buscas**. Devolve os
   domínios que mais aparecem, em quais buscas e por que parecem concorrentes.
2. **Confirmar.** O usuário revisa a lista: remove, adiciona à mão e salva até
   **5 concorrentes** por site.
3. **Medir.** Para cada concorrente, o Orbit roda a auditoria de uma página que
   já existe (sem rastrear o site inteiro) e o PageSpeed na página principal.
4. **Comparar.** Uma tabela lado a lado (nota, problemas graves, desempenho,
   título, descrição, tamanho do texto) e uma leitura da IA sobre o que eles
   fazem melhor e o que o site pode copiar.

A tela diz claramente que "aparece na busca" vem de um índice de busca na web,
não da posição no Google.

**Privacidade.** A regra de não reter dados do OpenRouter vale para os
modelos, não para a ferramenta de busca, que tem a própria política. Para a
busca só vão palavras-chave e nomes de domínio, nunca dados de clientes do
CRM. Isso fica registrado no código, junto de `PRIVACY_ROUTING`.

_Decisão do desenho (não do usuário):_ a chamada **não** abre exceção em
`PRIVACY_ROUTING`; continua passando por `getChatModel()` com
`data_collection: "deny"` e `zdr: true`. O primeiro passo da etapa 3 é
confirmar que a busca roda nessas condições com o modelo de SEO (o
OpenRouter recusa motores sem retenção zero, como o Firecrawl, e falha se não
houver nenhum). Se não rodar, a implementação para e o caminho volta ao
usuário; trocar de modelo ou relaxar a regra não são decididos sozinhos. Se o
custo da busca não vier em `usage.cost`, ele é somado à parte (buscas feitas ×
preço por busca) antes de gravar em `assistant_usage`.

**Custo.** Antes de rodar, a tela mostra a estimativa (número máximo de buscas
× preço por busca + modelo). O gasto real entra em `assistant_usage` com
`purpose = "seo"`. Com o teto atingido, o botão fica bloqueado com a mensagem
de limite que já existe.

## Regras de escrita da IA (todas as etapas)

- Tom calmo e direto; sem exclamação nem exagero.
- Explicar cada termo técnico em linguagem simples na primeira vez
  (canonical, meta description, rastreador, 301, dados estruturados).
- Observação não é causa: semelhança, aviso ou dado ausente não provam
  penalização nem motivo de posição.
- Nunca prometer tráfego. Volume, posição e tráfego só quando vierem de uma
  fonte, citando qual; estimativa é chamada de estimativa.
- Recomendações priorizadas, cada uma com o problema, o porquê e o que fazer.

## Onde aparece

Na página do site (`/app/seo/[id]`), em abas:

```
[ Visão geral ] [ Páginas ] [ Desempenho ] [ Palavras-chave ] [ Concorrência ]

Visão geral   nota da página principal, problemas do site por gravidade,
              resumo por IA (botão), última análise
Páginas       tabela das páginas rastreadas: status, título, problemas;
              filtro por tipo de problema
Desempenho    notas e Core Web Vitals das páginas medidas
Palavras-chave  conexão com o Search Console, tabela de buscas e páginas,
              oportunidades, leitura da IA (botão)
Concorrência  lista de concorrentes, botão "Descobrir", tabela comparativa,
              leitura da IA (botão)
```

O PDF de relatório que já existe continua cobrindo a página principal; incluir
as abas novas no PDF fica para depois.

## O que fica com quem implementa

- Formato do resultado guardado (sugestão: `seo_audits.result` com
  `version: 2` contendo páginas e problemas, mantendo a leitura da versão 1) e
  — obrigatório — os campos da página principal e as contagens no nível de
  cima do resultado e nas colunas de `seo_audits`, porque
  `portal_get_seo_audit` (`0046`/`0048`) entrega o `result` bruto ao portal,
  que precisa continuar igual;
  as tabelas novas para instantâneos do Search Console e concorrentes, com
  migrations a partir da próxima numeração livre.
- Como dividir o rastreamento no tempo da função (orçamento de tempo,
  continuação pelo cron ou `after()`), desde que uma análise manual termine
  sozinha e o resultado parcial seja marcado.
- Papéis: seguir as regras atuais do módulo de SEO (excluir só owner/admin);
  conectar o Search Console e salvar concorrentes, owner/admin.
- Quantas análises de site inteiro o cron faz por execução (hoje 3 sites de
  uma página).
- Testes: unitários para cada verificação nova e para as regras de
  oportunidade; RLS para as tabelas novas; rotas da IA com o modelo
  simulado.

## Entrega

Três PRs, nesta ordem, cada um utilizável sozinho:

1. Auditoria do site inteiro, verificações novas, PageSpeed e prompt novo.
2. Search Console, oportunidades e leitura de palavras-chave.
3. Concorrência.

## Variáveis novas

- `PAGESPEED_API_KEY` (opcional, server-only).
- `GOOGLE_SERVICE_ACCOUNT_JSON` (opcional, server-only; sem ela, a aba de
  palavras-chave fica indisponível).

Ambas entram no `AGENTS.md`, no `.env.example`, no diagnóstico de
`/plataforma` e no `docs/checklist-producao.md`.
