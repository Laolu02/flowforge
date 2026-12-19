"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { ConfirmDialog, EmptyState, PageHeader, PageLoader } from "@/components/ui";
import { api, fmtDate } from "@/lib/api";
import { useWorkspaceStore } from "@/stores/workspace";

type ProviderTab = "stripe" | "paypal" | "email" | "http" | "google-calendar" | "stripe-issuing";

const PROVIDERS: { key: ProviderTab; label: string; description: string }[] = [
  { key: "stripe", label: "Stripe", description: "Payments and checkout events" },
  { key: "paypal", label: "PayPal", description: "Orders, captures and payment events" },
  { key: "email", label: "Email", description: "Resend, SendByte or Gmail SMTP" },
  { key: "http", label: "Company backend / Inventory", description: "Read-only API connection" },
  { key: "google-calendar", label: "Google Calendar", description: "List and create calendar events" },
  { key: "stripe-issuing", label: "Stripe Issuing", description: "Approval-gated virtual card purchases" }
];

export default function IntegrationsPage() {
  const { workspaceId, setWorkspace, hydrate } = useWorkspaceStore();
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ProviderTab>("stripe");
  const [name, setName] = useState("");
  const [emailProvider, setEmailProvider] = useState<"resend" | "sendbyte" | "gmail">("resend");
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const requestSeq = useRef(0);

  useEffect(() => { hydrate(); }, [hydrate]);

  const loadWorkspaces = useCallback(async () => {
    try {
      const list = await api<any[]>("/api/workspaces");
      setWorkspaces(list);
      const current = useWorkspaceStore.getState().workspaceId;
      if (!current && list[0]) setWorkspace(list[0].id, list[0].name);
    } catch { /* workspace switcher in shell also loads this */ }
  }, [setWorkspace]);

  const load = useCallback(async () => {
    if (!workspaceId) { setIntegrations([]); setLoading(false); return; }
    const seq = ++requestSeq.current;
    setLoading(true);
    try {
      const list = await api<any[]>(`/api/integrations?workspaceId=${workspaceId}`);
      if (seq !== requestSeq.current) return;
      setIntegrations(list);
    }
    catch (err) { if (seq === requestSeq.current) setError(err instanceof Error ? err.message : "Failed to load integrations"); }
    finally { if (seq === requestSeq.current) setLoading(false); }
  }, [workspaceId]);

  useEffect(() => { void loadWorkspaces(); }, [loadWorkspaces]);
  useEffect(() => { void load(); }, [load]);

  function setField(key: string, value: string) { setForm(prev => ({ ...prev, [key]: value })); }
  const activeProvider = PROVIDERS.find(p => p.key === tab)!;

  function validateForm(): string | null {
    if (!workspaceId) return "Select or create a workspace first.";
    if (tab === "stripe" && !form.secretKey?.trim()) return "Enter your Stripe secret key.";
    if (tab === "paypal" && (!form.clientId?.trim() || !form.clientSecret?.trim())) return "Enter your PayPal client ID and client secret.";
    if (tab === "email" && !form.fromEmail?.trim()) return emailProvider === "gmail" ? "Enter the Gmail address." : "Enter the sender email address.";
    if (tab === "email" && emailProvider === "gmail" && !form.apiKey?.trim()) return "Enter the Google App Password for Gmail SMTP.";
    if (tab === "http" && !form.baseUrl?.trim()) return "Enter the service base URL.";
    if (tab === "google-calendar" && (!form.clientId?.trim() || !form.clientSecret?.trim() || !form.refreshToken?.trim())) return "Enter Google OAuth client ID, client secret and refresh token.";
    if (tab === "stripe-issuing" && !form.secretKey?.trim()) return "Enter your Stripe Issuing secret key.";
    return null;
  }

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) { setError(validationError); setNotice(null); return; }
    setBusy(true); setError(null); setNotice(null);
    try {
      const providerLabel = tab === "email" ? (emailProvider === "resend" ? "Resend" : emailProvider === "gmail" ? "Gmail SMTP" : "SendByte") : activeProvider.label;
      const body: Record<string, string> = { workspaceId: workspaceId!, name: name.trim() || `${providerLabel} connection` };
      for (const [k, v] of Object.entries(form)) if (v.trim()) body[k] = v.trim();
      if (tab === "email") body.emailProvider = emailProvider;
      await api(`/api/integrations/${tab}`, { method: "POST", body: JSON.stringify(body) });
      setForm({}); setName("");
      setNotice(`${providerLabel} connection saved. Credentials are encrypted at rest and never returned to the browser.`);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save connection"); }
    finally { setBusy(false); }
  }

  async function removeIntegration() {
    if (!deleteTarget) return;
    setDeleting(true); setError(null);
    try {
      await api(`/api/integrations/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not disconnect integration"); }
    finally { setDeleting(false); }
  }

  async function testConnection(id: string) {
    setError(null); setNotice(null);
    try {
      const result = await api<any>(`/api/integrations/${id}/test`, { method: "POST" });
      setNotice(`Credential check passed for ${result.provider}.`);
    } catch (err) { setError(err instanceof Error ? err.message : "Connection check failed"); }
  }

  return (
    <Shell>
      <PageHeader eyebrow="Connections" title="Integrations" subtitle="Connect the services your workflows use. Connections and credentials are scoped to the selected workspace." />

      {error && <div className="error-box" style={{ marginBottom: 12 }} role="alert">{error}</div>}
      {notice && <div className="info-box" style={{ marginBottom: 12 }} role="status">{notice}</div>}

      <div className="grid-2" style={{ alignItems: "start" }}>
        <div className="stack">
          <div className="card">
            <div className="card-header"><div><h2>Connected services</h2><div className="muted small">Available inside workflow action nodes</div></div><span className="badge neutral tabular">{integrations.length}</span></div>
            {loading ? <PageLoader label="Loading connections..." /> : integrations.length === 0 ? (
              <div className="card-body"><EmptyState title="No connections yet" message="Connect a provider using the form. Workflow nodes can then select the connection or use the workspace default for that provider." /></div>
            ) : (
              <div>
                {integrations.map(int => (
                  <div key={int.id} style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}>
                    <div className="spread" style={{ alignItems: "flex-start" }}>
                      <div style={{ minWidth: 0 }}>
                        <div className="row-wrap"><strong>{int.name}</strong><span className="badge teal">{int.provider}</span>{int.provider === "GENERIC_HTTP" && <span className="badge warning">READ-ONLY</span>}<span className={`badge dot ${int.isActive ? "active" : "neutral"}`}>{int.isActive ? "ACTIVE" : "INACTIVE"}</span></div>
                        <div className="muted xs mono" style={{ marginTop: 4 }}>{int.id}</div>
                        <div className="muted xs" style={{ marginTop: 3 }}>Added {fmtDate(int.createdAt)}</div>
                      </div>
                      <div className="row-wrap" style={{ justifyContent: "flex-end" }}>
                        <button className="btn sm secondary" onClick={() => void testConnection(int.id)}>Check credential</button>
                        <button className="btn sm danger" onClick={() => setDeleteTarget(int)}>Disconnect</button>
                      </div>
                    </div>
                    {int.provider === "STRIPE" && <div className="small mono" style={{ marginTop: 8, background: "var(--ivory)", border: "1px solid var(--border)", borderRadius: 6, padding: "6px 8px", wordBreak: "break-all" }}>POST /api/webhooks/stripe/{int.id}</div>}
                    {int.provider === "PAYPAL" && <div className="small mono" style={{ marginTop: 8, background: "var(--ivory)", border: "1px solid var(--border)", borderRadius: 6, padding: "6px 8px", wordBreak: "break-all" }}>POST /api/webhooks/paypal/{int.id}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card card-pad stack-sm">
            <h3>How connections are used</h3>
            <p className="muted small">Email, Stripe, PayPal and HTTP nodes can reference a specific connection by id in the builder. If a node leaves the connection empty, the workspace's first active connection for that provider is used.</p>
            <p className="muted small">Provider webhook paths are listed on each connected integration. Payment verification nodes should be configured with real sandbox credentials when testing end to end.</p>
          </div>
        </div>

        <form className="card card-pad stack" onSubmit={connect} noValidate>
          <div>
            <h2>Add a connection</h2>
            <p className="muted small" style={{ marginTop: 4 }}>Secrets are encrypted with AES-256-GCM before storage.</p>
          </div>
          <div className="field">
            <label htmlFor="connection-workspace">Workspace</label>
            <select
              id="connection-workspace"
              value={workspaceId ?? ""}
              onChange={e => {
                const ws = workspaces.find(w => w.id === e.target.value);
                if (ws) setWorkspace(ws.id, ws.name);
              }}
            >
              {workspaces.length === 0 && <option value="">No workspace available</option>}
              {workspaces.map(ws => <option key={ws.id} value={ws.id}>{ws.name}</option>)}
            </select>
            {workspaces.length === 0 && <span className="helper">Create a workspace in <Link href="/settings" style={{ textDecoration: "underline" }}>Settings</Link> before connecting a service.</span>}
          </div>
          <div className="integration-provider-grid" style={{ marginBottom: 0, gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            {PROVIDERS.map(p => (
              <button type="button" key={p.key} className={`provider-tile ${tab === p.key ? "active" : ""}`} onClick={() => { setTab(p.key); setForm({}); setError(null); }}>
                <strong>{p.label}</strong><span>{p.description}</span>
              </button>
            ))}
          </div>
          <div className="divider" />
          <div className="field"><label htmlFor="connection-name">Connection name</label><input id="connection-name" value={name} onChange={e => setName(e.target.value)} placeholder={`${tab === "email" ? (emailProvider === "resend" ? "Resend" : emailProvider === "gmail" ? "Gmail SMTP" : "SendByte") : activeProvider.label} — primary`} /></div>
          {tab === "stripe" && (
            <>
              <div className="field"><label htmlFor="stripe-key">Stripe secret key (sandbox)</label><input id="stripe-key" type="password" value={form.secretKey ?? ""} onChange={e => setField("secretKey", e.target.value)} placeholder="sk_test_…" /></div>
              <div className="field"><label htmlFor="stripe-wh">Webhook signing secret (optional)</label><input id="stripe-wh" type="password" value={form.webhookSecret ?? ""} onChange={e => setField("webhookSecret", e.target.value)} placeholder="whsec_…" /></div>
            </>
          )}
          {tab === "paypal" && (
            <>
              <div className="field"><label htmlFor="paypal-id">PayPal client ID</label><input id="paypal-id" value={form.clientId ?? ""} onChange={e => setField("clientId", e.target.value)} /></div>
              <div className="field"><label htmlFor="paypal-secret">PayPal client secret</label><input id="paypal-secret" type="password" value={form.clientSecret ?? ""} onChange={e => setField("clientSecret", e.target.value)} /></div>
              <div className="field"><label htmlFor="paypal-wh">PayPal webhook ID (optional for local dev)</label><input id="paypal-wh" value={form.webhookId ?? ""} onChange={e => setField("webhookId", e.target.value)} placeholder="WH-…" /></div>
            </>
          )}
          {tab === "email" && (
            <>
              <div className="field">
                <label htmlFor="email-provider">Email provider</label>
                <select id="email-provider" value={emailProvider} onChange={e => setEmailProvider(e.target.value as "resend" | "sendbyte" | "gmail")}>
                  <option value="resend">Resend (recommended without a verified domain)</option>
                  <option value="gmail">Gmail SMTP (App Password)</option>
                  <option value="sendbyte">SendByte</option>
                </select>
                <span className="helper">{emailProvider === "resend" ? "Resend can send from onboarding@resend.dev for testing to your own account email. Use your verified domain for production." : emailProvider === "gmail" ? "Uses smtp.gmail.com with an app password. Requires 2-Step Verification and a Google App Password (not your normal password)." : "SendByte uses the REST API and supports sandbox keys."}</span>
              </div>
              <div className="field">
                <label htmlFor="email-from">{emailProvider === "gmail" ? "Gmail address (sender and SMTP user)" : "From email"}</label>
                <input id="email-from" type="email" value={form.fromEmail ?? ""} onChange={e => setField("fromEmail", e.target.value)} placeholder={emailProvider === "resend" ? "onboarding@resend.dev" : emailProvider === "gmail" ? "yourname@gmail.com" : "notifications@yourdomain.com"} />
              </div>
              <div className="field">
                <label htmlFor="email-key">{emailProvider === "resend" ? "Resend API key" : emailProvider === "gmail" ? "Google App Password" : "SendByte API key"} (optional if configured at deployment)</label>
                <input id="email-key" type="password" value={form.apiKey ?? ""} onChange={e => setField("apiKey", e.target.value)} placeholder={emailProvider === "resend" ? "re_…" : emailProvider === "gmail" ? "16-character app password" : "sk_test_…"} />
              </div>
            </>
          )}
          {tab === "google-calendar" && (
            <>
              <div className="field"><label htmlFor="gcal-client">Google OAuth client ID</label><input id="gcal-client" value={form.clientId ?? ""} onChange={e => setField("clientId", e.target.value)} /></div>
              <div className="field"><label htmlFor="gcal-secret">Google OAuth client secret</label><input id="gcal-secret" type="password" value={form.clientSecret ?? ""} onChange={e => setField("clientSecret", e.target.value)} /></div>
              <div className="field"><label htmlFor="gcal-refresh">Refresh token</label><input id="gcal-refresh" type="password" value={form.refreshToken ?? ""} onChange={e => setField("refreshToken", e.target.value)} /><span className="helper">The Google account must have Calendar access and the refresh token stored securely.</span></div>
              <div className="field"><label htmlFor="gcal-cal">Calendar ID (optional)</label><input id="gcal-cal" value={form.calendarId ?? ""} onChange={e => setField("calendarId", e.target.value)} placeholder="primary" /></div>
            </>
          )}
          {tab === "stripe-issuing" && (
            <>
              <div className="field"><label htmlFor="issuing-key">Stripe secret key</label><input id="issuing-key" type="password" value={form.secretKey ?? ""} onChange={e => setField("secretKey", e.target.value)} placeholder="sk_test_…" /></div>
              <div className="field"><label htmlFor="issuing-cardholder">Cardholder ID (optional)</label><input id="issuing-cardholder" value={form.cardholderId ?? ""} onChange={e => setField("cardholderId", e.target.value)} placeholder="ich_…" /></div>
              <div className="field"><label htmlFor="issuing-card">Issued card ID (optional)</label><input id="issuing-card" value={form.cardId ?? ""} onChange={e => setField("cardId", e.target.value)} placeholder="ic_…" /><span className="helper">Purchases are approval-gated. Test-mode keys use Stripe Issuing test authorizations; live keys require the issued card at checkout.</span></div>
            </>
          )}
          {tab === "http" && (
            <>
              <div className="field"><label htmlFor="http-url">Base URL</label><input id="http-url" type="url" value={form.baseUrl ?? ""} onChange={e => setField("baseUrl", e.target.value)} placeholder="https://api.yourcompany.com" /></div>
              <div className="field"><label htmlFor="http-auth">Authorization header (optional)</label><input id="http-auth" type="password" value={form.authHeader ?? ""} onChange={e => setField("authHeader", e.target.value)} placeholder="Bearer …" /></div>
            </>
          )}
          <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving…" : `Connect ${tab === "email" ? (emailProvider === "resend" ? "Resend" : emailProvider === "gmail" ? "Gmail SMTP" : "SendByte") : activeProvider.label}`}</button>
        </form>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Disconnect integration?"
        message={`"${deleteTarget?.name ?? ""}" will be removed and its stored credential deleted. Workflow nodes that reference it will need another connection.`}
        confirmLabel="Disconnect"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={removeIntegration}
      />
    </Shell>
  );
}
