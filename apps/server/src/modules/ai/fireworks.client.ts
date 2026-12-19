import { fetchTyped } from "../../shared/fetch.js";
import { env } from "../../config.js";
import { AppError, badRequest } from "../../shared/errors.js";

export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }

export async function fireworksChat(messages: ChatMessage[], opts: { temperature?: number; maxTokens?: number } = {}): Promise<{ content: string; usage?: Record<string, unknown>; model: string }> {
  if (!env.FIREWORKS_API_KEY) throw new AppError(503, "AI_NOT_CONFIGURED", "FIREWORKS_API_KEY is not configured");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetchTyped("https://api.fireworks.ai/inference/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.FIREWORKS_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.FIREWORKS_MODEL,
        messages,
        temperature: opts.temperature ?? 0.2,
        max_tokens: opts.maxTokens ?? 4096,
        response_format: { type: "json_object" }
      }),
      signal: controller.signal
    });
    if (!res.ok) {
      const text = await res.text();
      if (res.status === 404 || res.status === 403) {
        throw new AppError(502, "AI_MODEL_UNAVAILABLE", `Fireworks rejected model "${env.FIREWORKS_MODEL}". Set FIREWORKS_MODEL to a model your account can access (for this Nexus plan, use "auto" or "nexus"). Provider detail: ${text.slice(0, 300)}`);
      }
      throw new AppError(502, "AI_PROVIDER_ERROR", `Fireworks request failed (${res.status}): ${text.slice(0, 300)}`);
    }
    const data = (await res.json()) as any;
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw badRequest("Fireworks returned no content");
    return { content, usage: data.usage, model: env.FIREWORKS_MODEL };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof Error && err.name === "AbortError") throw new AppError(504, "AI_TIMEOUT", "Fireworks request timed out");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
