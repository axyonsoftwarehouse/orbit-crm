# Integração Easy Prospect

A Easy Prospect (repositório `agencycrm`) usa o Orbit como CRM. São dois canais.

## 1. Eventos: `POST /api/integrations/easyprospect`

O site da Easy Prospect avisa o Orbit do que aconteceu lá. Tudo é gravado no
tenant de `EASYPROSPECT_TENANT_ID`.

| Evento            | Vira no Orbit                                                                    |
| ----------------- | -------------------------------------------------------------------------------- |
| `signup`          | lead (origem "Easy Prospect"), ou nota no lead que já tem o e-mail               |
| `sample_download` | lead, ou nota no lead que já tem o e-mail                                        |
| `support_message` | ticket com origem `integration`, ligado ao contato se o e-mail já for de cliente |
| `purchase`        | cliente (empresa e contato), fatura paga com itens e pagamento; lead convertido  |

- **Assinatura:** cabeçalho `X-Orbit-Signature: t=<unix>,v1=<hex>`, com
  `v1 = HMAC-SHA256(EASYPROSPECT_WEBHOOK_SECRET, "<t>.<corpo>")` e janela de 5 minutos.
- **Contrato:** `src/lib/integrations/easyprospect-events.ts`.
- **Idempotência:** chave `(source, event_id)` em `integration_events`. Reenviar um
  evento já processado devolve 200 sem gravar nada. A compra é procurada pela fatura
  com `reference_no = EP-<id da compra>`, então um reenvio depois de uma falha no meio
  só completa o que faltou.
- **Respostas:** 2xx = entregue; 400/413/422 = erro do pedido, não adianta reenviar;
  401, 409 e 5xx = tentar de novo (401 costuma ser segredo trocado de um lado só, e
  os eventos entram quando corrigirem). A Easy Prospect guarda os eventos numa fila e
  reenvia os pendentes.

## 2. API por token: `/api/integrations/v1/*`

Usada pelo assistente do admin da Easy Prospect.

| Método | Caminho                                      | Escopo  |
| ------ | -------------------------------------------- | ------- |
| GET    | `leads`, `tickets`, `tasks`, `projects`      | `read`  |
| POST   | `leads`, `tasks` (tarefa exige `project_id`) | `write` |

Filtros de leitura: `q`, `limit` (1 a 50), `scope=open|all`, `project_id` (tarefas).

O token (`Authorization: Bearer orb_...`) identifica o tenant; nenhum id de tenant
vem do pedido. O banco guarda só o SHA-256 em `integration_tokens`, e os escopos
`read` e `write` são separados. Limite: 120 chamadas por minuto por token.

```bash
node scripts/create-integration-token.mjs <slug-do-tenant> "Easy Prospect" read,write
```

O token aparece uma vez, na saída do script. Para revogar:
`update integration_tokens set revoked_at = now() where id = '<id>';`

## Configuração

No Orbit: `EASYPROSPECT_TENANT_ID` e `EASYPROSPECT_WEBHOOK_SECRET`.

No agencycrm (só valem com `ASSISTANT_ENABLED=true`):

- `ORBIT_URL`;
- `ORBIT_EVENTS_SECRET`, o mesmo valor de `EASYPROSPECT_WEBHOOK_SECRET`;
- `ORBIT_API_TOKEN`, o token criado pelo script acima.
