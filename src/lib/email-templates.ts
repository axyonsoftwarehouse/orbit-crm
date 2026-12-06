import { type Locale } from "@/lib/user-prefs"

export type EmailTemplateDefault = {
  label: string
  description: string
  subject: string
  body: string
}

const PT_TEMPLATES: Record<string, EmailTemplateDefault> = {
  task_due: {
    label: "Tarefa vencendo",
    description:
      "Lembrete enviado ao responsável quando a tarefa está a vencer.",
    subject: "[Orbit CRM] Tarefa vencendo: {{task}}",
    body: '<p>Sua tarefa <strong>{{task}}</strong> vence em {{due_date}}.</p><p><a href="{{url}}">Abrir tarefa</a></p>',
  },
  lead_next_step: {
    label: "Próximo passo do lead",
    description:
      "Lembrete enviado pela manhã ao responsável no dia do próximo passo.",
    subject: "[Orbit CRM] Próximo passo: {{lead}}",
    body: '<p>Próximo passo com <strong>{{lead}}</strong>: {{when}}.</p><p>{{note}}</p><p><a href="{{url}}">Abrir lead</a></p>',
  },
  invoice_overdue: {
    label: "Fatura vencida",
    description: "Aviso enviado aos administradores quando uma fatura vence.",
    subject: "[Orbit CRM] Fatura vencida {{number}}",
    body: '<p>A fatura <strong>{{number}}</strong> venceu em {{due_date}}.</p><p><a href="{{url}}">Abrir fatura</a></p>',
  },
  member_invite: {
    label: "Convite de equipe",
    description: "Enviado ao convidado com o link de aceite.",
    subject: "Convite para {{tenant}}",
    body: '<p>Você foi convidado para a empresa <strong>{{tenant}}</strong> no Orbit CRM.</p><p><a href="{{link}}">Aceitar convite</a></p><p>Ou copie e cole no navegador:<br />{{link}}</p>',
  },
  portal_invite: {
    label: "Convite do portal do cliente",
    description:
      'Enviado ao contato ao clicar em "Dar acesso": o link (válido por 7 dias) leva o cliente a definir a própria senha.',
    subject: "{{tenant}} convidou você para o portal do cliente",
    body: '<p>Olá, {{name}}!</p><p><strong>{{tenant}}</strong> liberou para você o acesso ao portal do cliente, onde você acompanha projetos, orçamentos, faturas e tickets.</p><p><a href="{{link}}">Criar minha senha e entrar</a></p><p>O link vale por 7 dias. Ou copie e cole no navegador:<br />{{link}}</p>',
  },
  social_publish_due: {
    label: "Post agendado (manual)",
    description:
      "Lembrete enviado ao autor quando um post agendado precisa ser publicado manualmente.",
    subject: "[Orbit CRM] Post para publicar: {{post}}",
    body: '<p>O post <strong>{{post}}</strong> está agendado para {{scheduled_at}}.</p><p>Abra o Orbit para copiar o conteúdo e publicar.</p><p><a href="{{url}}">Abrir post</a></p>',
  },
  estimate_sent: {
    label: "Orçamento enviado ao cliente",
    description:
      'Enviado aos contatos escolhidos ao clicar em "Enviar ao cliente" no orçamento. O PDF vai anexo.',
    subject: "Orçamento {{number}} · {{tenant}}",
    body: '<p>Olá,</p><p><strong>{{tenant}}</strong> enviou o orçamento <strong>{{number}}</strong> no valor de <strong>{{total}}</strong>, válido até {{date}}.</p><p>{{message}}</p><p><a href="{{link}}">Ver e responder o orçamento</a></p><p>O PDF segue em anexo.</p>',
  },
  invoice_sent: {
    label: "Fatura enviada ao cliente",
    description:
      'Enviada aos contatos escolhidos ao clicar em "Enviar ao cliente" na fatura. O PDF vai anexo.',
    subject: "Fatura {{number}} · {{tenant}}",
    body: '<p>Olá,</p><p><strong>{{tenant}}</strong> enviou a fatura <strong>{{number}}</strong> no valor de <strong>{{total}}</strong>, com vencimento em {{date}}.</p><p>{{message}}</p><p><a href="{{link}}">Ver a fatura</a></p><p>O PDF segue em anexo.</p>',
  },
  contract_sent: {
    label: "Contrato enviado para assinatura",
    description:
      'Enviado aos contatos escolhidos ao clicar em "Enviar para assinatura" no contrato. O PDF vai anexo.',
    subject: "Contrato {{title}} · {{tenant}}",
    body: '<p>Olá,</p><p><strong>{{tenant}}</strong> enviou o contrato <strong>{{title}}</strong> para assinatura.</p><p>{{message}}</p><p><a href="{{link}}">Ler e assinar o contrato</a></p><p>O PDF segue em anexo.</p>',
  },
  social_approval_requested: {
    label: "Post aguardando aprovação (cliente)",
    description:
      "Enviado aos contatos do cliente com acesso ao portal quando um post entra em aprovação.",
    subject: "[{{company}}] Post aguardando sua aprovação",
    body: '<p>Há um post aguardando a sua aprovação:</p><p><strong>{{post}}</strong></p><p><a href="{{url}}">Revisar no portal</a></p>',
  },
  social_approval_response: {
    label: "Resposta do cliente a um post",
    description:
      "Enviado ao autor do post (ou a owner/admin) quando o cliente aprova ou rejeita no portal.",
    subject: "[Orbit CRM] Cliente {{decision}} o post: {{post}}",
    body: '<p>O cliente <strong>{{decision}}</strong> o post <strong>{{post}}</strong>.</p><p>{{note}}</p><p><a href="{{url}}">Abrir post</a></p>',
  },
  portal_estimate_response: {
    label: "Resposta do cliente a um orçamento",
    description:
      "Enviado ao criador do orçamento (ou a owner/admin) quando o cliente aceita ou recusa no portal.",
    subject: "[Orbit CRM] {{company}} {{decision}} o orçamento {{number}}",
    body: '<p><strong>{{company}}</strong> {{decision}} o orçamento <strong>{{number}}</strong> pelo portal.</p><p><a href="{{url}}">Abrir orçamento</a></p>',
  },
  portal_ticket_opened: {
    label: "Ticket aberto pelo cliente",
    description:
      "Enviado ao responsável pelo ticket (ou a owner/admin) quando o cliente abre um ticket no portal.",
    subject: "[Orbit CRM] Novo ticket de {{company}}: {{number}} {{subject}}",
    body: '<p><strong>{{company}}</strong> abriu o ticket <strong>{{number}} {{subject}}</strong> pelo portal.</p><p>{{message}}</p><p><a href="{{url}}">Abrir ticket</a></p>',
  },
  portal_ticket_reply: {
    label: "Mensagem do cliente em ticket",
    description:
      "Enviado ao responsável pelo ticket (ou a owner/admin) quando o cliente responde pelo portal.",
    subject: "[Orbit CRM] {{company}} respondeu o ticket {{number}}",
    body: '<p><strong>{{company}}</strong> respondeu o ticket <strong>{{number}} {{subject}}</strong>:</p><p>{{message}}</p><p><a href="{{url}}">Abrir ticket</a></p>',
  },
  ticket_reply_client: {
    label: "Resposta da equipe em ticket (cliente)",
    description:
      "Enviado ao contato que abriu o ticket, se tiver acesso ao portal, quando a equipe responde (notas internas não disparam).",
    subject: "[{{tenant}}] Resposta no ticket {{number}}",
    body: '<p>Há uma nova resposta no seu ticket <strong>{{number}} {{subject}}</strong>:</p><p>{{message}}</p><p><a href="{{url}}">Ver no portal</a></p>',
  },
}

/**
 * Traduções (de-DE e en) de todos os modelos de e-mail — internos e externos.
 */
const TRANSLATIONS: Record<
  string,
  Partial<Record<Exclude<Locale, "pt-BR">, EmailTemplateDefault>>
> = {
  task_due: {
    "de-DE": {
      label: "Fällige Aufgabe",
      description:
        "Erinnerung an die verantwortliche Person, wenn die Aufgabe bald fällig ist.",
      subject: "[Orbit CRM] Aufgabe fällig: {{task}}",
      body: '<p>Ihre Aufgabe <strong>{{task}}</strong> ist am {{due_date}} fällig.</p><p><a href="{{url}}">Aufgabe öffnen</a></p>',
    },
    en: {
      label: "Task due",
      description:
        "Reminder sent to the assignee when a task is about to be due.",
      subject: "[Orbit CRM] Task due: {{task}}",
      body: '<p>Your task <strong>{{task}}</strong> is due on {{due_date}}.</p><p><a href="{{url}}">Open task</a></p>',
    },
  },
  lead_next_step: {
    "de-DE": {
      label: "Nächster Schritt beim Lead",
      description:
        "Erinnerung am Morgen an die verantwortliche Person am Tag des nächsten Schritts.",
      subject: "[Orbit CRM] Nächster Schritt: {{lead}}",
      body: '<p>Nächster Schritt bei <strong>{{lead}}</strong>: {{when}}.</p><p>{{note}}</p><p><a href="{{url}}">Lead öffnen</a></p>',
    },
    en: {
      label: "Lead next step",
      description:
        "Reminder sent in the morning to the assignee on the day of the next step.",
      subject: "[Orbit CRM] Next step: {{lead}}",
      body: '<p>Next step with <strong>{{lead}}</strong>: {{when}}.</p><p>{{note}}</p><p><a href="{{url}}">Open lead</a></p>',
    },
  },
  invoice_overdue: {
    "de-DE": {
      label: "Überfällige Rechnung",
      description:
        "Hinweis an die Administratoren, wenn eine Rechnung überfällig wird.",
      subject: "[Orbit CRM] Rechnung überfällig {{number}}",
      body: '<p>Die Rechnung <strong>{{number}}</strong> war am {{due_date}} fällig.</p><p><a href="{{url}}">Rechnung öffnen</a></p>',
    },
    en: {
      label: "Overdue invoice",
      description:
        "Notice sent to administrators when an invoice becomes overdue.",
      subject: "[Orbit CRM] Invoice overdue {{number}}",
      body: '<p>Invoice <strong>{{number}}</strong> was due on {{due_date}}.</p><p><a href="{{url}}">Open invoice</a></p>',
    },
  },
  member_invite: {
    "de-DE": {
      label: "Teameinladung",
      description:
        "Wird an die eingeladene Person mit dem Link zur Annahme gesendet.",
      subject: "Einladung zu {{tenant}}",
      body: '<p>Sie wurden zum Unternehmen <strong>{{tenant}}</strong> in Orbit CRM eingeladen.</p><p><a href="{{link}}">Einladung annehmen</a></p><p>Oder kopieren Sie den Link in den Browser:<br />{{link}}</p>',
    },
    en: {
      label: "Team invitation",
      description: "Sent to the invitee with the link to accept.",
      subject: "Invitation to {{tenant}}",
      body: '<p>You have been invited to the company <strong>{{tenant}}</strong> on Orbit CRM.</p><p><a href="{{link}}">Accept invitation</a></p><p>Or copy and paste this into your browser:<br />{{link}}</p>',
    },
  },
  portal_invite: {
    "de-DE": {
      label: "Einladung zum Kundenportal",
      description:
        "Wird an den Kontakt gesendet, wenn Sie auf „Zugang geben“ klicken: Über den Link (7 Tage gültig) legt der Kunde ein eigenes Passwort fest.",
      subject: "{{tenant}} lädt Sie zum Kundenportal ein",
      body: '<p>Guten Tag {{name}},</p><p><strong>{{tenant}}</strong> hat Ihren Zugang zum Kundenportal freigeschaltet. Dort können Sie Projekte, Angebote, Rechnungen und Tickets einsehen.</p><p><a href="{{link}}">Passwort festlegen und anmelden</a></p><p>Der Link ist 7 Tage gültig. Alternativ können Sie ihn in den Browser kopieren:<br />{{link}}</p>',
    },
    en: {
      label: "Client portal invitation",
      description:
        'Sent to the contact when clicking "Grant access": the link (valid for 7 days) lets the client set their own password.',
      subject: "{{tenant}} invited you to the client portal",
      body: '<p>Hello {{name}},</p><p><strong>{{tenant}}</strong> has granted you access to the client portal, where you can track projects, estimates, invoices, and tickets.</p><p><a href="{{link}}">Set my password and sign in</a></p><p>This link is valid for 7 days. Or copy and paste it into your browser:<br />{{link}}</p>',
    },
  },
  estimate_sent: {
    "de-DE": {
      label: "Angebot an Kunden gesendet",
      description:
        "Wird an die ausgewählten Kontakte gesendet, wenn Sie im Angebot auf „An Kunden senden“ klicken. Das PDF ist angehängt.",
      subject: "Angebot {{number}} · {{tenant}}",
      body: '<p>Guten Tag,</p><p><strong>{{tenant}}</strong> hat Ihnen das Angebot <strong>{{number}}</strong> über <strong>{{total}}</strong> gesendet (gültig bis {{date}}).</p><p>{{message}}</p><p><a href="{{link}}">Angebot ansehen und beantworten</a></p><p>Das PDF finden Sie im Anhang.</p>',
    },
    en: {
      label: "Estimate sent to client",
      description:
        'Sent to the selected contacts when clicking "Send to client" on an estimate. The PDF is attached.',
      subject: "Estimate {{number}} · {{tenant}}",
      body: '<p>Hello,</p><p><strong>{{tenant}}</strong> sent you estimate <strong>{{number}}</strong> for <strong>{{total}}</strong>, valid until {{date}}.</p><p>{{message}}</p><p><a href="{{link}}">View and respond to the estimate</a></p><p>The PDF is attached.</p>',
    },
  },
  invoice_sent: {
    "de-DE": {
      label: "Rechnung an Kunden gesendet",
      description:
        "Wird an die ausgewählten Kontakte gesendet, wenn Sie in der Rechnung auf „An Kunden senden“ klicken. Das PDF ist angehängt.",
      subject: "Rechnung {{number}} · {{tenant}}",
      body: '<p>Guten Tag,</p><p><strong>{{tenant}}</strong> hat Ihnen die Rechnung <strong>{{number}}</strong> über <strong>{{total}}</strong> gesendet (fällig am {{date}}).</p><p>{{message}}</p><p><a href="{{link}}">Rechnung ansehen</a></p><p>Das PDF finden Sie im Anhang.</p>',
    },
    en: {
      label: "Invoice sent to client",
      description:
        'Sent to the selected contacts when clicking "Send to client" on an invoice. The PDF is attached.',
      subject: "Invoice {{number}} · {{tenant}}",
      body: '<p>Hello,</p><p><strong>{{tenant}}</strong> sent you invoice <strong>{{number}}</strong> for <strong>{{total}}</strong>, due on {{date}}.</p><p>{{message}}</p><p><a href="{{link}}">View the invoice</a></p><p>The PDF is attached.</p>',
    },
  },
  contract_sent: {
    "de-DE": {
      label: "Vertrag zur Unterschrift gesendet",
      description:
        "Wird an die ausgewählten Kontakte gesendet, wenn Sie im Vertrag auf „Zur Unterschrift senden“ klicken.",
      subject: "Vertrag {{title}} · {{tenant}}",
      body: '<p>Guten Tag,</p><p><strong>{{tenant}}</strong> hat Ihnen den Vertrag <strong>{{title}}</strong> zur Unterschrift gesendet.</p><p>{{message}}</p><p><a href="{{link}}">Vertrag lesen und unterschreiben</a></p>',
    },
    en: {
      label: "Contract sent for signature",
      description:
        'Sent to the selected contacts when clicking "Send for signature" on a contract.',
      subject: "Contract {{title}} · {{tenant}}",
      body: '<p>Hello,</p><p><strong>{{tenant}}</strong> sent you the contract <strong>{{title}}</strong> for signature.</p><p>{{message}}</p><p><a href="{{link}}">Read and sign the contract</a></p>',
    },
  },
  social_approval_requested: {
    "de-DE": {
      label: "Beitrag wartet auf Freigabe (Kunde)",
      description:
        "Wird an Kundenkontakte mit Portalzugang gesendet, wenn ein Beitrag zur Freigabe bereitsteht.",
      subject: "[{{company}}] Beitrag wartet auf Ihre Freigabe",
      body: '<p>Ein Beitrag wartet auf Ihre Freigabe:</p><p><strong>{{post}}</strong></p><p><a href="{{url}}">Im Portal prüfen</a></p>',
    },
    en: {
      label: "Post awaiting approval (client)",
      description:
        "Sent to client contacts with portal access when a post is ready for approval.",
      subject: "[{{company}}] Post awaiting your approval",
      body: '<p>There is a post awaiting your approval:</p><p><strong>{{post}}</strong></p><p><a href="{{url}}">Review in the portal</a></p>',
    },
  },
  social_publish_due: {
    "de-DE": {
      label: "Geplanter Beitrag (manuell)",
      description:
        "Erinnerung an den Autor, wenn ein geplanter Beitrag manuell veröffentlicht werden muss.",
      subject: "[Orbit CRM] Beitrag zu veröffentlichen: {{post}}",
      body: '<p>Der Beitrag <strong>{{post}}</strong> ist für {{scheduled_at}} geplant.</p><p>Öffnen Sie Orbit, um den Inhalt zu kopieren und zu veröffentlichen.</p><p><a href="{{url}}">Beitrag öffnen</a></p>',
    },
    en: {
      label: "Scheduled post (manual)",
      description:
        "Reminder sent to the author when a scheduled post must be published manually.",
      subject: "[Orbit CRM] Post to publish: {{post}}",
      body: '<p>The post <strong>{{post}}</strong> is scheduled for {{scheduled_at}}.</p><p>Open Orbit to copy the content and publish it.</p><p><a href="{{url}}">Open post</a></p>',
    },
  },
  social_approval_response: {
    "de-DE": {
      label: "Kundenantwort auf einen Beitrag",
      description:
        "Wird an den Autor (oder Owner/Admin) gesendet, wenn der Kunde im Portal freigibt oder ablehnt.",
      subject: "[Orbit CRM] Kundenantwort zum Beitrag: {{post}}",
      body: '<p>Der Kunde hat den Beitrag <strong>{{post}}</strong> beantwortet ({{decision}}).</p><p>{{note}}</p><p><a href="{{url}}">Beitrag öffnen</a></p>',
    },
    en: {
      label: "Client response to a post",
      description:
        "Sent to the post author (or owner/admin) when the client approves or rejects in the portal.",
      subject: "[Orbit CRM] Client response on post: {{post}}",
      body: '<p>The client responded to post <strong>{{post}}</strong> ({{decision}}).</p><p>{{note}}</p><p><a href="{{url}}">Open post</a></p>',
    },
  },
  portal_estimate_response: {
    "de-DE": {
      label: "Kundenantwort auf ein Angebot",
      description:
        "Wird an den Ersteller (oder Owner/Admin) gesendet, wenn der Kunde im Portal antwortet.",
      subject: "[Orbit CRM] {{company}} — Angebot {{number}}",
      body: '<p><strong>{{company}}</strong> hat auf das Angebot <strong>{{number}}</strong> im Portal geantwortet ({{decision}}).</p><p><a href="{{url}}">Angebot öffnen</a></p>',
    },
    en: {
      label: "Client response to an estimate",
      description:
        "Sent to the estimate creator (or owner/admin) when the client responds in the portal.",
      subject: "[Orbit CRM] {{company}} — estimate {{number}}",
      body: '<p><strong>{{company}}</strong> responded to estimate <strong>{{number}}</strong> in the portal ({{decision}}).</p><p><a href="{{url}}">Open estimate</a></p>',
    },
  },
  portal_ticket_opened: {
    "de-DE": {
      label: "Neues Ticket vom Kunden",
      description:
        "Wird an die verantwortliche Person (oder Owner/Admin) gesendet, wenn ein Kunde im Portal ein Ticket eröffnet.",
      subject:
        "[Orbit CRM] Neues Ticket von {{company}}: {{number}} {{subject}}",
      body: '<p><strong>{{company}}</strong> hat das Ticket <strong>{{number}} {{subject}}</strong> im Portal eröffnet.</p><p>{{message}}</p><p><a href="{{url}}">Ticket öffnen</a></p>',
    },
    en: {
      label: "New ticket opened by client",
      description:
        "Sent to the assignee (or owner/admin) when a client opens a ticket in the portal.",
      subject:
        "[Orbit CRM] New ticket from {{company}}: {{number}} {{subject}}",
      body: '<p><strong>{{company}}</strong> opened ticket <strong>{{number}} {{subject}}</strong> in the portal.</p><p>{{message}}</p><p><a href="{{url}}">Open ticket</a></p>',
    },
  },
  portal_ticket_reply: {
    "de-DE": {
      label: "Kundennachricht im Ticket",
      description:
        "Wird an die verantwortliche Person (oder Owner/Admin) gesendet, wenn der Kunde im Portal antwortet.",
      subject: "[Orbit CRM] {{company}} hat auf Ticket {{number}} geantwortet",
      body: '<p><strong>{{company}}</strong> hat auf Ticket <strong>{{number}} {{subject}}</strong> geantwortet:</p><p>{{message}}</p><p><a href="{{url}}">Ticket öffnen</a></p>',
    },
    en: {
      label: "Client reply on ticket",
      description:
        "Sent to the assignee (or owner/admin) when the client replies in the portal.",
      subject: "[Orbit CRM] {{company}} replied to ticket {{number}}",
      body: '<p><strong>{{company}}</strong> replied to ticket <strong>{{number}} {{subject}}</strong>:</p><p>{{message}}</p><p><a href="{{url}}">Open ticket</a></p>',
    },
  },
  ticket_reply_client: {
    "de-DE": {
      label: "Antwort des Teams im Ticket (Kunde)",
      description:
        "Wird an den Kontakt gesendet, der das Ticket eröffnet hat (sofern Portalzugang besteht), wenn das Team antwortet.",
      subject: "[{{tenant}}] Antwort zu Ticket {{number}}",
      body: '<p>Es gibt eine neue Antwort zu Ihrem Ticket <strong>{{number}} {{subject}}</strong>:</p><p>{{message}}</p><p><a href="{{url}}">Im Portal ansehen</a></p>',
    },
    en: {
      label: "Team reply on ticket (client)",
      description:
        "Sent to the contact who opened the ticket (if they have portal access) when the team replies.",
      subject: "[{{tenant}}] Reply on ticket {{number}}",
      body: '<p>There is a new reply on your ticket <strong>{{number}} {{subject}}</strong>:</p><p>{{message}}</p><p><a href="{{url}}">View in the portal</a></p>',
    },
  },
}

export type EmailTemplateLocales = { "pt-BR": EmailTemplateDefault } & Partial<
  Record<Locale, EmailTemplateDefault>
>

export const EMAIL_TEMPLATES: Record<string, EmailTemplateLocales> =
  Object.fromEntries(
    Object.entries(PT_TEMPLATES).map(([key, ptBR]) => [
      key,
      { "pt-BR": ptBR, ...TRANSLATIONS[key] },
    ]),
  )

/** Modelo padrão no idioma pedido; cai para pt-BR se não houver tradução. */
export function emailTemplateDefault(
  key: string,
  locale: Locale = "pt-BR",
): EmailTemplateDefault | undefined {
  const entry = EMAIL_TEMPLATES[key]
  return entry?.[locale] ?? entry?.["pt-BR"]
}

export function renderTemplate(
  text: string,
  vars: Record<string, string>,
): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? "")
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}
