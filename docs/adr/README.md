# Architecture decision records

Cada arquivo aqui registra uma decisão sobre como o Orbit é construído: o que escolhemos, por quê, e o que isso exige do código que vem depois. São curtos de propósito. Leia os que tocam a área antes de mudá-la, e cite o número (`ADR 0001`) em comentário ou PR quando o motivo mora aqui.

## Regras

- **Uma decisão por arquivo**, numerado em ordem: NNNN seguido de título curto em kebab-case. Copie `0000-template.md`.
- **ADR mesclado não é reescrito.** Quando a decisão muda, entra um ADR novo que a substitui, e o antigo recebe `Superseded by NNNN`. Corrigir typo ou caminho velho é permitido.
- **Toda decisão de arquitetura, ou mudança numa, vem com ADR no mesmo PR.** Isso vale para tabela que quebra um padrão, chamada externa nova, família de job nova, serviço opcional novo, e mudança em dado, dinheiro, tempo, acesso ou storage.
- **Nomeie o código.** O ADR aponta o arquivo, a função e o teste que o mantêm verdadeiro. Decisão que nenhum teste fiscaliza diz isso em `Enforced by`.
- Caminhos citados aqui são verificados no CI (`npm run docs:check`): renomear arquivo falha o build até o ADR nomear o novo lugar.

## Índice

| ADR                                          | Decisão                                                            |
| -------------------------------------------- | ------------------------------------------------------------------ |
| [0001](0001-tenant-boundary.md)              | O tenant é a fronteira de dados, e quem a impõe é o banco          |
| [0002](0002-i18n-parity.md)                  | Três idiomas com paridade de chaves e locale resolvido no servidor |
| [0003](0003-server-actions-trust-nothing.md) | Server action revalida sessão e tenant a cada chamada              |
