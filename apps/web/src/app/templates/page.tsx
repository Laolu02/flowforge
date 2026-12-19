"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/Shell";
import { PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { BUSINESS_CATEGORIES } from "@/lib/categories";
import { WORKFLOW_TEMPLATES } from "@/lib/templates";
import { useWorkspaceStore } from "@/stores/workspace";

export default function TemplatesPage() {
  const router = useRouter();
  const { workspaceId, hydrate } = useWorkspaceStore();
  const [category, setCategory] = useState<string>("All");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { hydrate(); }, [hydrate]);

  const categories = useMemo(() => ["All", ...BUSINESS_CATEGORIES.filter(cat => WORKFLOW_TEMPLATES.some(t => t.category === cat))], []);
  const templates = useMemo(() => category === "All" ? WORKFLOW_TEMPLATES : WORKFLOW_TEMPLATES.filter(t => t.category === category), [category]);

  async function useTemplate(templateId: string) {
    if (!workspaceId) return;
    const template = WORKFLOW_TEMPLATES.find(t => t.id === templateId);
    if (!template) return;
    setBusyId(templateId); setError(null);
    try {
      const created = await api<any>("/api/workflows", {
        method: "POST",
        body: JSON.stringify({ workspaceId, name: template.name, description: template.summary, definition: template.definition })
      });
      router.push(`/workflows/${created.workflow.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create workflow from template"); }
    finally { setBusyId(null); }
  }

  return (
    <Shell>
      <PageHeader eyebrow="Template library" title="Templates" subtitle="Ready-made automations for common SMB processes. Each template creates an editable draft in your workspace." />

      {!workspaceId && <div className="info-box" style={{ marginBottom: 14 }}>Select or create a workspace in Settings before using a template.</div>}
      {error && <div className="error-box" style={{ marginBottom: 14 }} role="alert">{error}</div>}

      <div className="tabs" role="tablist" aria-label="Template categories">
        {categories.map(cat => (
          <button key={cat} role="tab" aria-selected={category === cat} className={`tab ${category === cat ? "active" : ""}`} onClick={() => setCategory(cat)}>{cat}</button>
        ))}
      </div>

      <div className="template-grid">
        {templates.map(template => (
          <article key={template.id} className="card template-card">
            <div className="spread">
              <span className="badge teal">{template.category}</span>
              <span className="muted xs">{template.definition.nodes.length} nodes</span>
            </div>
            <div>
              <h2>{template.name}</h2>
              <p className="muted small" style={{ marginTop: 5 }}>{template.summary}</p>
            </div>
            <div>
              <h4 className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>Problem it solves</h4>
              <p className="small" style={{ color: "var(--ink-soft)" }}>{template.problem}</p>
            </div>
            <div>
              <h4 className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>Steps automated</h4>
              <ol className="template-steps">{template.steps.map(step => <li key={step}>{step}</li>)}</ol>
            </div>
            <div className="template-foot">
              <span className="muted xs">Creates a draft you can edit</span>
              <button className="btn primary sm" onClick={() => useTemplate(template.id)} disabled={!workspaceId || busyId !== null}>{busyId === template.id ? "Creating…" : "Use template"}</button>
            </div>
          </article>
        ))}
      </div>
    </Shell>
  );
}
