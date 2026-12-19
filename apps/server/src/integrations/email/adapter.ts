import { fetchTyped } from "../../shared/fetch.js";
import { env } from "../../config.js";
import { badRequest } from "../../shared/errors.js";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export function resolveSendByteEndpoint(apiUrl: string): string {
  const trimmed = apiUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.pathname === "" || url.pathname === "/") return `${trimmed}/v1/emails`;
    return trimmed;
  } catch {
    return trimmed;
  }
}

export async function sendViaSendByte(input: SendEmailInput, secrets: Record<string, string> = {}, idempotencyKey?: string): Promise<Record<string, unknown>> {
  const rawApiUrl = secrets.apiUrl || env.SENDBYTE_API_URL;
  const apiKey = secrets.apiKey || env.SENDBYTE_API_KEY;
  const from = secrets.fromEmail || env.SENDBYTE_FROM_EMAIL;
  if (!rawApiUrl || !apiKey || !from) throw badRequest("SendByte email integration is not configured");
  const endpoint = resolveSendByteEndpoint(rawApiUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetchTyped(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        ...(input.text ? { text: input.text } : {}),
        ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {})
      }),
      signal: controller.signal
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`SendByte error ${res.status}: ${body.slice(0, 300)}`);
    let parsed: unknown = body;
    try { parsed = JSON.parse(body); } catch { /* keep string */ }
    return {
      messageId: (parsed as any)?.id ?? (parsed as any)?.data?.id ?? (parsed as any)?.messageId ?? null,
      provider: "sendbyte",
      response: parsed
    };
  } finally {
    clearTimeout(timer);
  }
}


export function resolveResendEndpoint(apiUrl: string): string {
  const trimmed = (apiUrl || "https://api.resend.com/emails").trim().replace(/\/+$/, "");
  try {
    const url = new URL(trimmed);
    if (url.pathname === "" || url.pathname === "/") return `${trimmed}/emails`;
    return trimmed;
  } catch {
    return trimmed;
  }
}

export async function sendViaResend(input: SendEmailInput, secrets: Record<string, string> = {}, idempotencyKey?: string): Promise<Record<string, unknown>> {
  const apiKey = secrets.apiKey || env.RESEND_API_KEY;
  const from = secrets.fromEmail || env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) throw badRequest("Resend email integration is not configured");
  const endpoint = resolveResendEndpoint(secrets.apiUrl || env.RESEND_API_URL || "https://api.resend.com/emails");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetchTyped(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {})
      },
      body: JSON.stringify({
        from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        ...(input.text ? { text: input.text } : {})
      }),
      signal: controller.signal
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`Resend error ${res.status}: ${body.slice(0, 300)}`);
    let parsed: unknown = body;
    try { parsed = JSON.parse(body); } catch { /* keep string */ }
    return {
      messageId: (parsed as any)?.id ?? (parsed as any)?.data?.id ?? null,
      provider: "resend",
      response: parsed
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface GmailSettings {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  appPassword: string;
  from: string;
}

export function resolveGmailSettings(secrets: Record<string, string> = {}): GmailSettings {
  const user = secrets.user || secrets.fromEmail || env.GMAIL_USER;
  const appPassword = secrets.appPassword || secrets.apiKey || env.GMAIL_APP_PASSWORD;
  const from = secrets.fromEmail || env.GMAIL_FROM_EMAIL || user;
  if (!user || !appPassword || !from) {
    throw badRequest("Gmail SMTP is not configured. Connect Gmail in Integrations or set GMAIL_USER and GMAIL_APP_PASSWORD.");
  }
  const host = secrets.smtpHost || env.GMAIL_SMTP_HOST || "smtp.gmail.com";
  const port = Number(secrets.smtpPort || env.GMAIL_SMTP_PORT || 465);
  return { host, port, secure: port === 465, user, appPassword, from };
}

export async function sendViaGmail(input: SendEmailInput, secrets: Record<string, string> = {}): Promise<Record<string, unknown>> {
  const { host, port, secure, user, appPassword, from } = resolveGmailSettings(secrets);
  const nodemailer = await import("nodemailer");
  const transporter = nodemailer.default.createTransport({
    host,
    port,
    secure,
    auth: { user, pass: appPassword },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 15000
  });
  try {
    const info = await transporter.sendMail({
      from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      ...(input.text ? { text: input.text } : {})
    });
    return {
      messageId: info.messageId ?? null,
      accepted: info.accepted ?? [],
      rejected: info.rejected ?? [],
      provider: "gmail",
      response: info.response ?? null
    };
  } finally {
    transporter.close();
  }
}
