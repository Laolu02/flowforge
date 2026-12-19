"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { EmptyState, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { inferBusinessCategory } from "@/lib/categories";
import { useWorkspaceStore } from "@/stores/workspace";

const EXAMPLE = "When a new lead submits our website form, send a welcome email, wait one hour, then escalate the lead to sales if their score is 70 or higher.";

export default function AssistantPage() {
  const router = useRouter();
  const { workspaceId, hydrate } = useWorkspaceStore();
  const [prompt, setPrompt] = useState("");
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [refineTarget, setRefineTarget] = useState("");
  const [refineInstruction, setRefineInstruction] = useState("");
  const [result, setResult] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { hydrate(); }, [hydrate]);

  const loadWorkflows = useCallback(async () => {
    if (!workspaceId) return;
    try { setWorkflows(await api<any[]>(`/api/workflows?workspaceId=${workspaceId}`)); } catch { /* optional selector */ }
  }, [workspaceId]);
  useEffect(() => { void loadWorkflows(); }, [loadWorkflows]);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId || !prompt.trim()) return;
    setBusy(true); setError(null); setResult(null);
    try {
      const data = await api<any>("/api/ai/generate", { method: "POST", body: JSON.stringify({ workspaceId, prompt: prompt.trim() }) });
      setResult(data);
    } catch (err) { setError(err instanceof Error ? err.message : "Generation failed"); }
    finally { setBusy(false); }
  }

  async function refine() {
    if (!workspaceId || !refineTarget || !refineInstruction.trim()) return;
    setBusy(true); setError(null); setResult(null);
    try {
      const existing = await api<any>(`/api/workflows/${refineTarget}`);
      const data = await api<any>("/api/ai/refine", {
        method: "POST",
        body: JSON.stringify({ workspaceId, workflow: existing.definition, instruction: refineInstruction.trim() })
      });
      setResult(data);
    } catch (err) { setError(err instanceof Error ? err.message : "Refinement failed"); }
    finally { setBusy(false); }
  }

  async function saveDraft() {
    if (!workspaceId || !result?.workflow) return;
    setSaving(true); setError(null);
    try {
      const created = await api<any>("/api/workflows", {
        method: "POST",
        body: JSON.stringify({
          workspaceId,
          name: result.workflow.name || "Generated workflow",
          description: result.workflow.description ?? result.explanation?.slice(0, 1000),
          definition: result.workflow
        })
      });
      router.push(`/workflows/${created.workflow.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save draft"); }
    finally { setSaving(false); }
  }

  return (
    <Shell>
      <PageHeader eyebrow="AI planning" title="AI Assistant" subtitle="Describe a repetitive business process. FlowForge drafts a workflow using only supported nodes, then validates the graph before saving." />

      {!workspaceId && <div className="info-box" style={{ marginBottom: 14 }}>Select or create a workspace in <Link href="/settings" style={{ textDecoration: "underline" }}>Settings</Link> before generating a draft.</div>}
      {error && <div className="error-box" style={{ marginBottom: 14 }} role="alert">{error}</div>}

      <div className="ai-layout">
        <div className="stack">
          <form className="ai-prompt-card stack" onSubmit={generate}>
            <div>
              <h2>Describe your process</h2>
              <p>Include the trigger, the steps that should happen, and any conditions or notifications.</p>
            </div>
            <div className="field">
              <label htmlFor="ai-prompt" style={{ color: "rgba(245,242,234,0.8)" }}>Business process description</label>
              <textarea id="ai-prompt" value={prompt} onChange={e => setPrompt(e.target.value)} placeholder={EXAMPLE} />
            </div>
            <div className="spread" style={{ flexWrap: "wrap" }}>
              <button type="button" className="btn sm on-dark" onClick={() => setPrompt(EXAMPLE)}>Use example prompt</button>
              <button type="submit" className="btn primary" disabled={!workspaceId || !prompt.trim() || busy}>{busy ? "Drafting…" : "Generate workflow draft"}</button>
            </div>
          </form>

          <div className="card card-pad stack">
            <div>
              <h3>Refine an existing workflow</h3>
              <p className="muted small" style={{ marginTop: 3 }}>Use this to revise a saved workflow. The refined result is saved as a new draft so the original stays intact.</p>
            </div>
            <div className="form-row">
              <div className="field">
                <label htmlFor="refine-target">Workflow</label>
                <select id="refine-target" value={refineTarget} onChange={e => setRefineTarget(e.target.value)}>
                  <option value="">Select a workflow</option>
                  {workflows.map(wf => <option key={wf.id} value={wf.id}>{wf.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="refine-instruction">Change to make</label>
                <input id="refine-instruction" value={refineInstruction} onChange={e => setRefineInstruction(e.target.value)} placeholder="Add a notification step when the condition is false" />
              </div>
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn secondary" onClick={refine} disabled={!workspaceId || !refineTarget || !refineInstruction.trim() || busy}>{busy ? "Refining…" : "Refine workflow"}</button>
            </div>
          </div>
        </div>

        <div className="stack">
          {!result ? (
            <div className="card card-pad">
              <EmptyState title="Your draft will appear here" message="Generated workflows show a summary, assumptions, warnings and a node preview. Nothing is saved until you choose to save the draft." />
            </div>
          ) : (
            <div className="card">
              <div className="card-header">
                <div><h2>{result.workflow?.name ?? "Generated draft"}</h2><div className="muted small" style={{ marginTop: 3 }}>{inferBusinessCategory({ name: result.workflow?.name, description: result.workflow?.description, definition: result.workflow })}</div></div>
                <button className="btn primary sm" onClick={saveDraft} disabled={saving}>{saving ? "Saving…" : "Save draft & open builder"}</button>
              </div>
              <div className="card-body stack">
                {result.explanation && <p className="small" style={{ color: "var(--ink-soft)" }}>{result.explanation}</p>}
                {result.assumptions?.length > 0 && <div><h4 style={{ marginBottom: 4 }}>Assumptions</h4><ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>{result.assumptions.map((a: string, i: number) => <li key={i}>{a}</li>)}</ul></div>}
                {result.warnings?.length > 0 && <div className="warning-box"><strong>Warnings</strong>{result.warnings.map((w: string, i: number) => <div key={i}>{w}</div>)}</div>}
                {result.missingInformation?.length > 0 && <div className="info-box"><strong>Missing information</strong>{result.missingInformation.map((m: string, i: number) => <div key={i}>{m}</div>)}</div>}
                <div>
                  <div className="spread" style={{ marginBottom: 6 }}><h3>Node preview</h3><span className="muted xs">{result.workflow?.nodes?.length ?? 0} nodes · {result.workflow?.edges?.length ?? 0} connections</span></div>
                  <div className="preview-node-list">
                    {(result.workflow?.nodes ?? []).map((n: any) => (
                      <div key={n.id} className="preview-node">
                        <span><strong>{n.name}</strong> <span className="muted mono xs">{n.id}</span></span>
                        <span className="badge neutral">{n.type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}

