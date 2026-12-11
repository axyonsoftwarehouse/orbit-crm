# 0002 — Três idiomas com paridade de chaves e locale resolvido no servidor

**Status:** Aceita

## Contexto

O produto atende o Werner (pt-BR) e o padrasto dele (de-DE), e o código nasceu em pt-BR. Traduzir tela por tela, sem regra, produz o pior resultado: metade em cada idioma, e a chave que existe num arquivo e falta no outro só aparece quando alguém abre a tela no idioma errado.

## Decisão

Três idiomas: `pt-BR` (referência), `de-DE` e `en`, sem prefixo na URL, em `next-intl`. O locale é resolvido no servidor, nesta ordem: `profiles.locale` com sessão, cookie `orbit_locale` sem sessão, `Accept-Language`, e por fim `pt-BR`. As mensagens ficam em `src/messages/{pt-BR,de-DE,en}.json`, com as mesmas chaves e nenhuma string vazia. Datas e valores usam `formatDate`/`formatMoney` de `src/lib/format.ts` com o `locale` e o `timeZone` do perfil.

## Consequências

- Fácil: adicionar texto é adicionar chave nos três arquivos; a falta quebra o teste, não a tela.
- Caro: cada PR de feature paga a tradução três vezes, e uma etapa parcial deixa o módulo meio traduzido — por isso o plano de tradução vai por módulo inteiro.

## Enforced by

`tests/unit/i18n-base.test.ts` compara as chaves dos três arquivos, testa `resolveLocale`, `formatDate`/`formatMoney` e o erro de validação traduzido.

## Supersede

Nenhum.
