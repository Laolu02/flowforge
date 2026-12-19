import { fetchTyped } from "../../shared/fetch.js";
import { badRequest } from "../../shared/errors.js";

export interface CalendarSecrets {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  calendarId?: string;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchTyped(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw new Error(`Google Calendar request timed out after ${timeoutMs}ms`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function calendarAccessToken(secrets: CalendarSecrets): Promise<string> {
  const { clientId, clientSecret, refreshToken } = secrets;
  if (!clientId || !clientSecret || !refreshToken) {
    throw badRequest("Google Calendar integration is missing clientId, clientSecret or refreshToken");
  }
  const res = await fetchWithTimeout("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    }).toString()
  });
  const body = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok || typeof body.access_token !== "string") {
    throw new Error(`Google Calendar token refresh failed (${res.status}): ${String(body.error_description ?? body.error ?? "unknown")}`);
  }
  return body.access_token;
}

function calendarBase(calendarId?: string): string {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId || "primary")}/events`;
}

export async function listCalendarEvents(secrets: CalendarSecrets, input: { calendarId?: string; q?: string; timeMin?: string; timeMax?: string; maxResults?: number }) {
  const token = await calendarAccessToken(secrets);
  const calendarId = input.calendarId || secrets.calendarId || "primary";
  const url = new URL(calendarBase(calendarId));
  if (input.q) url.searchParams.set("q", input.q);
  if (input.timeMin) url.searchParams.set("timeMin", input.timeMin);
  if (input.timeMax) url.searchParams.set("timeMax", input.timeMax);
  url.searchParams.set("maxResults", String(input.maxResults ?? 10));
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  const res = await fetchWithTimeout(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({})) as Record<string, any>;
  if (!res.ok) throw new Error(`Google Calendar list failed (${res.status}): ${body?.error?.message ?? "unknown"}`);
  const items = Array.isArray(body.items) ? body.items : [];
  return {
    events: items.map((item: any) => ({
      id: item.id,
      summary: item.summary ?? "",
      description: item.description ?? null,
      location: item.location ?? null,
      status: item.status ?? null,
      start: item.start?.dateTime ?? item.start?.date ?? null,
      end: item.end?.dateTime ?? item.end?.date ?? null,
      htmlLink: item.htmlLink ?? null,
      attendees: (item.attendees ?? []).map((a: any) => a.email).filter(Boolean)
    })),
    count: items.length
  };
}

export async function createCalendarEvent(secrets: CalendarSecrets, input: {
  calendarId?: string; summary?: string; description?: string; location?: string;
  start?: string; end?: string; timeZone?: string; attendees?: string[];
}) {
  if (!input.summary) throw badRequest("Calendar event summary is required");
  if (!input.start || !input.end) throw badRequest("Calendar event start and end are required");
  const token = await calendarAccessToken(secrets);
  const calendarId = input.calendarId || secrets.calendarId || "primary";
  const res = await fetchWithTimeout(calendarBase(calendarId), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: input.summary,
      ...(input.description ? { description: input.description } : {}),
      ...(input.location ? { location: input.location } : {}),
      start: { dateTime: input.start, ...(input.timeZone ? { timeZone: input.timeZone } : {}) },
      end: { dateTime: input.end, ...(input.timeZone ? { timeZone: input.timeZone } : {}) },
      ...(input.attendees?.length ? { attendees: input.attendees.map(email => ({ email })) } : {})
    })
  });
  const body = await res.json().catch(() => ({})) as Record<string, any>;
  if (!res.ok) throw new Error(`Google Calendar create failed (${res.status}): ${body?.error?.message ?? "unknown"}`);
  return { eventId: body.id ?? null, htmlLink: body.htmlLink ?? null, status: body.status ?? null, summary: body.summary ?? input.summary };
}
