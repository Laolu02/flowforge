"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/Shell";
import { ConfirmDialog, EmptyState, PageHeader, PageLoader, StatusBadge } from "@/components/ui";
import { api, fmtDate } from "@/lib/api";
import { BUSINESS_CATEGORIES, inferBusinessCategory } from "@/lib/categories";
import { useWorkspaceStore } from "@/stores/workspace";

function starterDefinition() {
  return {
    schemaVersion: 1 as const,
    name: "Untitled workflow",
    description: "Manual starter workflow",
    triggerNodeId: "trigger",
    nodes: [
      { id: "trigger", type: "trigger.manual" as const, name: "Manual Trigger", config: {}, position: { x: 80, y: 200 } },
      { id: "transform", type: "transform.map" as const, name: "Prepare Payload", config: { mappings: { payload: "{{trigger}}" } }, position: { x: 380, y: 200 } }
    ],
    edges: [{ id: "e1", source: "trigger", target: "transform" }],
    settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
  };
}

export default function WorkflowsPage() {
  const router = useRouter();
  const { workspaceId, hydrate } = useWorkspaceStore();
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [executions, setExecutions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("updated");
  const [archiveTarget, setArchiveTarget] = useState<any | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => { hydrate(); }, [hydrate]);

  const load = useCallback(async () => {
    if (!workspaceId) { setLoading(false); return; }
    const seq = ++requestSeq.current;
    setLoading(true); setError(null);
    try {
      const [wf, ex] = await Promise.all([
        api<any[]>(`/api/workflows?workspaceId=${workspaceId}`),
        api<any[]>(`/api/executions?workspaceId=${workspaceId}`)
      ]);
      if (seq !== requestSeq.current) return;
      setWorkflows(wf); setExecutions(ex);
    } catch (err) { if (seq === requestSeq.current) setError(err instanceof Error ? err.message : "Failed to load workflows"); }
    finally { if (seq === requestSeq.current) setLoading(false); }
  }, [workspaceId]);
  useEffect(() => { void load(); }, [load]);

  const executionStats = useMemo(() => {
    const map = new Map<string, { last: any | null; success: number; failed: number }>();
    for (const exec of executions) {
      const entry = map.get(exec.workflowId) ?? { last: null, success: 0, failed: 0 };
      if (!entry.last) entry.last = exec;
      if (exec.status === "COMPLETED") entry.success++;
      if (exec.status === "FAILED") entry.failed++;
      map.set(exec.workflowId, entry);
    }
    return map;
  }, [executions]);

  const rows = useMemo(() => {
    const list = workflows.map(wf => {
      const category = inferBusinessCategory({ name: wf.name, description: wf.description });
      const stats = executionStats.get(wf.id) ?? { last: null, success: 0, failed: 0 };
      return { ...wf, category, stats };
    }).filter(wf => {
      const q = query.trim().toLowerCase();
      const matchesQuery = !q || `${wf.name} ${wf.description ?? ""}`.toLowerCase().includes(q);
      const matchesStatus = statusFilter === "ALL" || wf.status === statusFilter;
      const matchesCategory = categoryFilter === "ALL" || wf.category === categoryFilter;
      return matchesQuery && matchesStatus && matchesCategory;
    });
    return list.sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "runs") return (b.stats.success + b.stats.failed) - (a.stats.success + a.stats.failed);
      if (sortBy === "created") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [workflows, executionStats, query, statusFilter, categoryFilter, sortBy]);

  async function createStarter() {
    if (!workspaceId) return;
    setBusy(true); setError(null);
    try {
      const created = await api<any>("/api/workflows", {
        method: "POST",
        body: JSON.stringify({ workspaceId, name: "Untitled workflow", description: "Manual starter workflow", definition: starterDefinition() })
      });
      router.push(`/workflows/${created.workflow.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create workflow"); }
    finally { setBusy(false); }
  }

  async function archiveWorkflow() {
    if (!archiveTarget) return;
    setBusy(true); setError(null);
    try {
      await api(`/api/workflows/${archiveTarget.id}/archive`, { method: "POST" });
      setArchiveTarget(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not archive workflow"); }
    finally { setBusy(false); }
  }

  return (
    <Shell>
      <PageHeader eyebrow="Automation" title="Workflows" subtitle="Create, organize and monitor automations across sales, finance, operations, marketing and support.">
        <Link className="btn secondary" href="/assistant">Draft with AI</Link>
        <Link className="btn secondary" href="/templates">Use a template</Link>
        <button className="btn primary" onClick={createStarter} disabled={!workspaceId || busy}>{busy ? "Creating…" : "New workflow"}</button>
      </PageHeader>

      {error && <div className="error-box" style={{ marginBottom: 12 }} role="alert">{error}</div>}
      {!workspaceId && !loading && <div className="info-box" style={{ marginBottom: 12 }}>Select or create a workspace in <Link href="/settings" style={{ textDecoration: "underline" }}>Settings</Link> to manage workflows.</div>}

      <div className="card">
        <div className="filter-bar">
          <input type="search" aria-label="Search workflows" placeholder="Search name or description" value={query} onChange={e => setQuery(e.target.value)} />
          <select aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="ALL">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
          </select>
          <select aria-label="Filter by business category" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="ALL">All categories</option>
            {BUSINESS_CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            <option value="General Operations">General Operations</option>
          </select>
          <select aria-label="Sort workflows" value={sortBy} onChange={e => setSortBy(e.target.value)} style={{ marginLeft: "auto" }}>
            <option value="updated">Recently updated</option>
            <option value="created">Newest created</option>
            <option value="name">Name A–Z</option>
            <option value="runs">Most executed</option>
          </select>
        </div>
        {loading ? <PageLoader label="Loading workflows..." /> : rows.length === 0 ? (
          <div className="card-body">
            <EmptyState
              title={workflows.length === 0 ? "No workflows yet" : "No workflows match these filters"}
              message={workflows.length === 0 ? "Start with a blank workflow, use a template for a common business process, or describe your process in the AI Assistant." : "Try a different search term or reset the filters."}
              action={workflows.length === 0 ? <div className="row-wrap" style={{ justifyContent: "center" }}><button className="btn primary" onClick={createStarter} disabled={!workspaceId || busy}>Create workflow</button><Link className="btn" href="/templates">Browse templates</Link><Link className="btn" href="/assistant">Open AI Assistant</Link></div> : <button className="btn sm" onClick={() => { setQuery(""); setStatusFilter("ALL"); setCategoryFilter("ALL"); }}>Clear filters</button>}
            />
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table responsive-table">
              <thead>
                <tr><th>Workflow</th><th>Category</th><th>Status</th><th>Last execution</th><th>Outcomes</th><th>Updated</th><th /></tr>
              </thead>
              <tbody>
                {rows.map(wf => (
                  <tr key={wf.id}>
                    <td data-label="Workflow" style={{ maxWidth: 320 }}>
                      <Link href={`/workflows/${wf.id}`} className="strong" style={{ color: "var(--navy)" }}>{wf.name}</Link>
                      <div className="muted small truncate" style={{ maxWidth: 300 }}>{wf.description || "No description"}</div>
                    </td>
                    <td data-label="Category"><span className="badge neutral">{wf.category}</span></td>
                    <td data-label="Status"><StatusBadge status={wf.status} /></td>
                    <td data-label="Last execution" className="small">
                      {wf.stats.last ? (
                        <div><StatusBadge status={wf.stats.last.status} /><div className="muted" style={{ marginTop: 4 }}>{fmtDate(wf.stats.last.createdAt)}</div></div>
                      ) : <span className="muted">Never executed</span>}
                    </td>
                    <td data-label="Outcomes" className="small tabular">
                      {wf.stats.success + wf.stats.failed === 0 ? <span className="muted">—</span> : <span><span style={{ color: "var(--success)", fontWeight: 600 }}>{wf.stats.success} ok</span>{" · "}<span style={{ color: wf.stats.failed ? "var(--danger)" : "var(--muted)", fontWeight: 600 }}>{wf.stats.failed} failed</span></span>}
                    </td>
                    <td data-label="Updated" className="muted small">{fmtDate(wf.updatedAt)}</td>
                    <td data-label="Actions">
                      <div className="row" style={{ justifyContent: "flex-end" }}>
                        {wf.status !== "ARCHIVED" && <button className="btn sm ghost" onClick={() => setArchiveTarget(wf)}>Archive</button>}
                        <Link className="btn sm secondary" href={`/workflows/${wf.id}`}>Open builder</Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!archiveTarget}
        title="Archive workflow?"
        message={`"${archiveTarget?.name ?? ""}" will be archived and will no longer accept new executions. Existing execution history is preserved.`}
        confirmLabel="Archive workflow"
        busy={busy}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={archiveWorkflow}
      />
    </Shell>
  );
}
