"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { BrandLogo } from "@/components/BrandLogo";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify({ email, password }) });
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <section className="auth-art">
        <BrandLogo size="lg" variant="light" />
        <div>
          <h1>Automate repetitive business processes. Connect the tools you already use.</h1>
          <p>Spend more time growing your business. FlowForge helps teams design, validate and run reliable workflows across sales, finance, operations, marketing and support.</p>
          <div className="auth-points">
            <span>Describe processes in plain language</span>
            <span>Review and refine every step in a visual builder</span>
            <span>Track persisted execution history and outcomes</span>
          </div>
        </div>
        <p className="xs" style={{ color: "rgba(245,242,234,0.5)", letterSpacing: "0.08em", textTransform: "uppercase" }}>Plan · Build · Run</p>
      </section>
      <section className="auth-panel">
        <form className="auth-form" onSubmit={submit}>
          <div>
            <h2>{mode === "login" ? "Sign in to your workspace" : "Create your FlowForge account"}</h2>
            <p className="muted small" style={{ marginTop: 4 }}>{mode === "login" ? "Continue managing your team's automations." : "Create an account, then set up your first workspace."}</p>
          </div>
          {error && <div className="error-box" role="alert">{error}</div>}
          <div className="field">
            <label htmlFor="email">Work email</label>
            <input id="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" autoComplete="email" />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </div>
          <button className="btn primary" type="submit" disabled={busy}>{busy ? "Working…" : mode === "login" ? "Sign in" : "Create account"}</button>
          <button type="button" className="btn ghost" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(null); }}>
            {mode === "login" ? "Need an account? Register" : "Already registered? Sign in"}
          </button>
        </form>
      </section>
    </div>
  );
}
