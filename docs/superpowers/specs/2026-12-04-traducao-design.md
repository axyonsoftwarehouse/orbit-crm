# Tradução do Orbit (alemão e inglês) — etapa 1: base e módulos de prospecção

Data: 04/12/2026 · Status: para aprovação

## Por que

Hoje só duas pessoas vão usar o Orbit: o usuário, no Brasil e em português, e o padrasto dele. O padrasto é idoso, mora em Colônia (Alemanha), fala alemão e usa o Orbit sozinho, quase sempre no computador. Ele achou o CRM confuso, e o motivo principal é que o sistema não está em alemão.

Eles ainda não começaram a usar o Orbit. A tradução é o último passo antes disso: com as telas no idioma de cada um e o Copiloto ajudando, eles começam a prospectar clientes para a Easy Prospect.

Sucesso é o padrasto abrir o Orbit e trabalhar em alemão nos módulos de prospecção (Copiloto, leads, clientes, agenda e tarefas) sem tropeçar em português.

## Objetivos

- Três idiomas de interface: português (`pt-BR`), alemão (`de-DE`) e inglês (`en`). Cada pessoa escolhe o seu no perfil.
- Uma estrutura de tradução que sirva ao sistema inteiro, para os próximos módulos entrarem com PRs pequenos.
- Traduzir nesta etapa:
  - a moldura do app: menu lateral, cabeçalho, menu do usuário, busca rápida, "Novo", sininho, troca de empresa e a página inicial "Hoje";
  - o Copiloto;
  - leads, clientes, agenda e tarefas;
  - os componentes compartilhados que essas telas usam: comentários, anexos, tags, campos personalizados, paginação, importar e exportar;
  - a aba de perfil e preferências das Configurações (onde se escolhe o idioma) e a aba Notificações;
  - as telas de entrada: login, esqueci a senha, redefinir senha e convite.
- Datas, números e moeda no formato do idioma da pessoa.
- Os avisos que o Orbit gera para a pessoa no idioma dela:
  - sininho;
  - push;
  - e-mails internos (tarefa vencendo, próximo passo do lead, fatura vencida, convite de equipe);
  - mensagens de erro e de validação das telas traduzidas.

## Não é objetivo nesta etapa

- **Módulos ainda não traduzidos** continuam em português para todos, até o PR de cada um: orçamentos, faturas, contratos, projetos, timesheet, SEO, social, tickets, metas, relatórios, despesas, itens, base de conhecimento, exportar e as demais abas das Configurações. Os nomes deles no menu são traduzidos.
- **Etapa 2, "o que sai para fora":**
  - o campo de idioma no cliente ou contato, com inglês como padrão;
  - o portal do cliente;
  - orçamentos, faturas e contratos em PDF ou link;
  - e-mails para clientes.
  - Fica para depois, junto com a caixa de entrada (item 5). Eles ainda não mandam documentos a clientes.
- **Dados dos próprios usuários:** nomes de etapas do funil, categorias, tags, textos de modelos de e-mail personalizados pelo tenant. Não são traduzidos; o usuário renomeia o que quiser.
- **Painel `/plataforma`** (super admin) e páginas legais (`/privacidade`, `/termos`).
- **Idioma na URL** (`/de/app/...`). As rotas continuam as mesmas.

## Anti-objetivos

- Tela meio traduzida dentro de um módulo dito "traduzido". Dentro do escopo, nenhum texto visível fica em português para quem escolheu alemão ou inglês.
- Alemão com cara de tradução automática. O texto deve ser natural, curto e com o tratamento "Sie".
- Quebrar a experiência atual em português: o padrão continua `pt-BR` e as telas não mudam para quem não troca o idioma.
- Piorar o desempenho de forma perceptível (por exemplo, mandar os três idiomas inteiros para o navegador).

## Abordagens consideradas

1. **next-intl (escolhida pelo usuário).** Biblioteca padrão de i18n para o App Router, com um arquivo de mensagens por idioma, plural, datas, números e moeda, e uso em componentes de servidor e de cliente.
   - O idioma vem do perfil sem prefixo na URL (modo "sem roteamento por idioma" da biblioteca).
   - Custo: uma dependência nova.
2. **Dicionário próprio em TypeScript.** Não adiciona nada, mas reinventa plural e formatos e vira manutenção nossa. Descartada.
3. **Texto em português como chave, com extração automática** (estilo gettext/Lingui). Mexe menos no início, mas as ferramentas se dão mal com componentes de servidor do Next 15. Descartada.

## Decisões

- **Idiomas:** `pt-BR` (padrão e fonte), `de-DE` e `en`. Migração nova (0075) amplia o check de `profiles.locale` para incluir `en` (hoje aceita só `pt-BR` e `de-DE`) e `LOCALES` em `src/lib/user-prefs.ts`.
- **De onde vem o idioma:**
  - logado: `profiles.locale`;
  - telas de entrada (sem sessão): o cabeçalho `Accept-Language` do navegador, em que `de*` vira `de-DE`, `pt*` vira `pt-BR` e o resto vira `en`;
  - um seletor discreto de idioma nas telas de entrada, guardado em cookie, tem prioridade sobre o navegador;
  - depois do login, vale o perfil.
- **Escolha do idioma:** em Configurações → Assistente já existe o seletor `pt-BR`/`de-DE`. Ele passa a ter os três idiomas e fica numa aba de perfil e preferências que todos veem, não só quem usa o Copiloto. Trocar o idioma recarrega a interface na hora.
- **Organização das mensagens:** um arquivo por idioma, dividido por área (`common`, `nav`, `leads`, `clients`, `calendar`, `tasks`, `copilot`, `settings`, `auth`, `notifications`, `validation`…). As chaves ficam em inglês. O arquivo `pt-BR` é a referência: um teste falha se uma chave existir num idioma e faltar em outro.
- **Avisos guardados no banco** (sininho): o texto é gerado no idioma do destinatário no momento da criação. `createNotification` passa a receber chave e parâmetros e lê o `locale` do perfil do destinatário. Avisos já gravados ficam como estão. Push e e-mail interno usam o mesmo texto.
- **E-mails internos:** os modelos padrão passam a existir nos três idiomas. Se o tenant personalizou um modelo, a versão dele é usada como está.
- **Validações:** as mensagens de erro do Zod nas telas traduzidas saem no idioma da pessoa.
- **Formatos:** `src/lib/format.ts` deixa de fixar `pt-BR` e recebe o idioma, preservando o fuso já existente.
- **IA:**
  - o Copiloto já responde no idioma do perfil e passa a cobrir `en`;
  - o resumo do "Hoje" (briefing) também segue o idioma do perfil;
  - textos de ferramentas e cartões de confirmação do Copiloto entram na tradução.
- **Dados compartilhados (decidido pelo usuário):** os dois trabalham na mesma empresa no Orbit, com os mesmos clientes. Os nomes que vocês criam e os dois veem (etapas do funil, categorias e tags) ficam em **inglês**, que é neutro para os dois e igual ao que sai para clientes. O sistema não traduz esses dados. Renomear as etapas e categorias que já existem é um passo manual em Configurações e entra no checklist desta etapa. O padrão para empresas novas continua como está.
- **Qualidade do alemão:**
  - o texto em alemão e inglês é escrito pelo Claude, com "Sie" e frases curtas;
  - o padrasto revisa usando o próprio Orbit, e as correções viram PRs pequenos;
  - termos de CRM com uso consagrado em alemão podem ficar em inglês quando for o natural (por exemplo "Lead").

## Decisões tomadas por mim (a revisar)

- **Painéis de outros módulos dentro das telas traduzidas** (a ficha do cliente, a visão 360 e o "Hoje" mostram orçamentos, faturas, contratos, projetos e tickets): os títulos, os rótulos e os selos de status desses painéis são traduzidos nesta etapa. As páginas desses módulos, abertas pelo link, continuam em português até o PR de cada uma.
- **Convite de equipe:** quem é convidado ainda não tem perfil. O formulário de convite ganha um campo de idioma, que começa com o idioma de quem convida. O idioma fica gravado no convite (coluna nova na migração 0075) e define o e-mail e a tela de aceite. Ao aceitar, vira o `locale` do perfil novo.
- **Idioma do destinatário de um aviso:** é lido por um helper só de servidor com o cliente admin, que busca apenas `profiles.locale`. Sob RLS um usuário pode não enxergar o perfil de outro.
- **E2E:** o teste novo em `de-DE` entra no job E2E (Playwright) que já roda no CI contra o Supabase local, como o do Copiloto e o do push.
- **Validação:** um mapa de erros do Zod por idioma, aplicado globalmente conforme o idioma da requisição. Módulos ainda não traduzidos que usam os mesmos schemas também recebem mensagens traduzidas, o que é uma melhoria aceitável.

## Restrições

- Next.js 15 App Router, React 19 e Supabase com RLS; regras do AGENTS.md (actions revalidam tenant, `dbError`, migrations novas).
- Usuário no fuso Europe/Berlin: datas e horas continuam pelo fuso do perfil, só o formato muda.
- Legibilidade: escala de texto do perfil (100/125/150%) continua valendo. Textos em alemão são mais longos e não podem quebrar botões e menus nessas escalas.
- O CI exige format, lint, typecheck, testes, build, RLS e E2E. Os E2E e testes existentes que procuram textos em português continuam passando, porque o padrão é `pt-BR`.

## O que fica para quem constrói

- Nomes exatos das chaves e divisão fina dos arquivos.
- Como passar o idioma para componentes de cliente (provider da biblioteca na moldura do app).
- Ordem dos PRs. Sugestão:
  1. a base (biblioteca, idioma no perfil, formatos, seletor e telas de entrada);
  2. a moldura e o "Hoje";
  3. leads e clientes;
  4. agenda e tarefas;
  5. o Copiloto;
  6. avisos e e-mails internos.
  - Cada PR deixa o sistema funcionando.
- Um teste E2E que entra como usuário `de-DE` e confere textos em alemão nas telas do escopo.
