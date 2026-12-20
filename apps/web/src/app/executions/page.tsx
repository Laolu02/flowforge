"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { ConfirmDialog, EmptyState, PageHeader, PageLoader, StatusBadge } from "@/components/ui";
import { api, fmtDate } from "@/lib/api";
import { useWorkspaceStore } from "@/stores/workspace";

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "IN_PROGRESS", label: "In progress" },
  { key: "COMPLETED", label: "Completed" },
  { key: "FAILED", label: "Failed" }
];

function ExecutionsInner() {
  const search = useSearchParams();
  const initialId = search.get("id");
  const { workspaceId, hydrate } = useWorkspaceStore();
  const [executions, setExecutions] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [detail, setDetail] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState<string | null>(null);
  const listSeq = useRef(0);

  useEffect(() => { hydrate(); }, [hydrate]);
  useEffect(() => { setSelectedId(initialId); }, [initialId]);

  const loadList = useCallback(async () => {
    if (!workspaceId) { setExecutions([]); return; }
    const seq = ++listSeq.current;
    setLoading(true); setError(null);
    try {
      const list = await api<any[]>(`/api/executions?workspaceId=${workspaceId}`);
      if (seq !== listSeq.current) return;
      setExecutions(list);
    }
    catch (err) { if (seq === listSeq.current) setError(err instanceof Error ? err.message : "Failed to load executions"); }
    finally { if (seq === listSeq.current) setLoading(false); }
  }, [workspaceId]);

  const loadDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    try { setDetail(await api<any>(`/api/executions/${id}`)); }
    catch (err) { setError(err instanceof Error ? err.message : "Failed to load execution"); }
    finally { setLoadingDetail(false); }
  }, []);

  useEffect(() => { void loadList(); }, [loadList]);
  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const isActive = detail && ["QUEUED", "RUNNING", "WAITING"].includes(detail.status);

  useEffect(() => {
    if (!selectedId || !isActive) return;
    const es = new EventSource(`/api/executions/${selectedId}/events?after=0`);
    es.addEventListener("execution", () => { void loadDetail(selectedId); void loadList(); });
    es.addEventListener("end", () => { es.close(); void loadDetail(selectedId); void loadList(); });
    es.onerror = () => { es.close(); };
    // Polling fallback keeps updates working when SSE is unavailable (e.g. serverless deployments).
    const poll = setInterval(() => { void loadDetail(selectedId); void loadList(); }, 3000);
    return () => { es.close(); clearInterval(poll); };
  }, [selectedId, isActive, loadDetail, loadList]);

  const filtered = useMemo(() => executions.filter(exec => {
    const q = query.trim().toLowerCase();
    const matchesQuery = !q || `${exec.workflow?.name ?? ""} ${exec.id}`.toLowerCase().includes(q);
    const inProgress = ["QUEUED", "RUNNING", "WAITING"].includes(exec.status);
    const matchesStatus = statusFilter === "ALL" || (statusFilter === "IN_PROGRESS" ? inProgress : exec.status === statusFilter);
    return matchesQuery && matchesStatus;
  }), [executions, query, statusFilter]);

  async function decideApproval(approvalId: string, decision: "approve" | "reject") {
    if (!detail) return;
    setApprovalBusy(approvalId); setError(null);
    try {
      await api(`/api/executions/${detail.id}/approvals/${approvalId}/${decision}`, { method: "POST" });
      await loadDetail(detail.id);
      await loadList();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update approval"); }
    finally { setApprovalBusy(null); }
  }

  async function cancelExecution() {
    if (!detail) return;
    setCancelling(true); setError(null);
    try {
      await api(`/api/executions/${detail.id}/cancel`, { method: "POST" });
      setCancelOpen(false);
      await loadDetail(detail.id);
      await loadList();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not cancel execution"); }
    finally { setCancelling(false); }
  }

  const nodes = detail?.nodeExecutions ?? [];

  return (
    <Shell>
      <PageHeader eyebrow="Runtime" title="Executions" subtitle="Persisted execution history and node-level outcomes. Select a run to inspect what happened.">
        {selectedId && <button className="btn secondary" onClick={() => void loadDetail(selectedId)} disabled={loadingDetail}>{loadingDetail ? "Refreshing…" : "Refresh details"}</button>}
      </PageHeader>

      {!workspaceId && <div className="info-box" style={{ marginBottom: 12 }}>Select or create a workspace in <Link href="/settings" style={{ textDecoration: "underline" }}>Settings</Link> to view execution history.</div>}
      {error && <div className="error-box" style={{ marginBottom: 12 }} role="alert">{error}</div>}

      <div className="exec-layout">
        <div className="card">
          <div className="card-header">
            <div><h2>Execution history</h2><div className="muted small">Most recent persisted runs</div></div>
            <button className="btn sm ghost" onClick={() => void loadList()} disabled={loading}>Refresh</button>
          </div>
          <div className="filter-bar" style={{ padding: "10px 14px" }}>
            <input type="search" aria-label="Search executions" placeholder="Search workflow or id" value={query} onChange={e => setQuery(e.target.value)} style={{ width: "100%" }} />
          </div>
          <div className="tabs" style={{ margin: 0, padding: "0 10px" }}>
            {FILTERS.map(f => <button key={f.key} className={`tab ${statusFilter === f.key ? "active" : ""}`} onClick={() => setStatusFilter(f.key)}>{f.label}</button>)}
          </div>
          {loading ? <PageLoader label="Loading executions..." /> : filtered.length === 0 ? (
            <div className="card-body">
              <EmptyState title={executions.length === 0 ? "No executions recorded" : "No executions match"} message={executions.length === 0 ? "Run a workflow test from the builder or trigger a published workflow. Persisted runs will be listed here." : "Try a different filter or search term."} action={executions.length === 0 ? <Link href="/workflows" className="btn sm">Go to workflows</Link> : undefined} />
            </div>
          ) : (
            <div>
              {filtered.map(exec => (
                <button key={exec.id} className={`exec-list-item ${selectedId === exec.id ? "active" : ""}`} onClick={() => setSelectedId(exec.id)}>
                  <div className="spread">
                    <strong className="small truncate">{exec.workflow?.name ?? "Workflow"}</strong>
                    <StatusBadge status={exec.status} />
                  </div>
                  <div className="muted xs mono" style={{ marginTop: 4 }}>{exec.id.slice(0, 8)} · {fmtDate(exec.createdAt)}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          {!selectedId ? (
            <div className="card card-pad">
              <EmptyState title="Select an execution" message="Choose a run from the history to inspect its trigger payload, node statuses, outputs and logs." />
            </div>
          ) : loadingDetail && !detail ? (
            <div className="card card-pad"><PageLoader label="Loading execution details..." /></div>
          ) : detail ? (
            <>
              <div className="card card-pad stack">
                <div className="spread">
                  <div>
                    <h2>{detail.workflow?.name ?? "Execution"}</h2>
                    <div className="muted small mono">{detail.id}</div>
                  </div>
                  <div className="row">
                    <StatusBadge status={detail.status} />
                    {isActive && <button className="btn sm danger" onClick={() => setCancelOpen(true)}>Cancel run</button>}
                  </div>
                </div>
                <div className="grid-4" style={{ gap: 10 }}>
                  <div className="panel card-pad"><div className="muted xs">Created</div><div className="small">{fmtDate(detail.createdAt)}</div></div>
                  <div className="panel card-pad"><div className="muted xs">Started</div><div className="small">{fmtDate(detail.startedAt)}</div></div>
                  <div className="panel card-pad"><div className="muted xs">Completed</div><div className="small">{fmtDate(detail.completedAt)}</div></div>
                  <div className="panel card-pad"><div className="muted xs">Nodes</div><div className="small tabular">{nodes.length}</div></div>
                </div>
                {detail.error && <div className="error-box"><strong>Execution error:</strong> {detail.error.message ?? JSON.stringify(detail.error)}</div>}
                <details>
                  <summary className="small strong" style={{ cursor: "pointer" }}>Trigger payload</summary>
                  <pre className="log-view mono" style={{ marginTop: 8 }}>{JSON.stringify(detail.triggerPayload ?? {}, null, 2)}</pre>
                </details>
              </div>

              {detail.approvals?.length > 0 && (
                <div className="card">
                  <div className="card-header"><h2>Purchase approvals</h2><span className="badge neutral">{detail.approvals.length}</span></div>
                  <div className="card-body stack-sm">
                    {detail.approvals.map((approval: any) => (
                      <div key={approval.id} className="node-status">
                        <div style={{ minWidth: 0 }}>
                          <strong>{approval.merchant}</strong> <span className="badge neutral">{approval.currency} {approval.amount}</span>
                          {approval.description && <div className="muted small" style={{ marginTop: 3 }}>{approval.description}</div>}
                          <div className="muted xs" style={{ marginTop: 3 }}>Node: {approval.nodeId} · Requested {fmtDate(approval.requestedAt)}</div>
                        </div>
                        <div className="row-wrap" style={{ justifyContent: "flex-end" }}>
                          <StatusBadge status={approval.status} />
                          {approval.status === "PENDING" && (
                            <>
                              <button className="btn sm primary" disabled={approvalBusy === approval.id} onClick={() => void decideApproval(approval.id, "approve")}>{approvalBusy === approval.id ? "Working…" : "Approve"}</button>
                              <button className="btn sm danger" disabled={approvalBusy === approval.id} onClick={() => void decideApproval(approval.id, "reject")}>Reject</button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="card">
                <div className="card-header"><h2>Node states</h2><span className="badge neutral">{nodes.length}</span></div>
                <div className="card-body">
                  {nodes.length === 0 ? <p className="muted small">No node records were persisted for this execution.</p> : (
                    <div className="node-status-list">
                      {nodes.map((n: any) => (
                        <div key={n.nodeId} className="node-status">
                          <div style={{ minWidth: 0 }}>
                            <strong className="mono small">{n.nodeId}</strong>
                            {n.attempt > 0 && <span className="muted xs"> · attempt {n.attempt}</span>}
                            {n.error && <div className="small" style={{ color: "var(--danger)", marginTop: 3 }}>{n.error.message ?? JSON.stringify(n.error)}</div>}
                            {n.output && <details style={{ marginTop: 4 }}><summary className="muted xs" style={{ cursor: "pointer" }}>Output</summary><pre className="log-view mono" style={{ marginTop: 6, maxHeight: 160 }}>{JSON.stringify(n.output, null, 2)}</pre></details>}
                          </div>
                          <StatusBadge status={n.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {detail.logs?.length > 0 && (
                <div className="card">
                  <div className="card-header"><h2>Execution log</h2><span className="muted xs">{detail.logs.length} entries</span></div>
                  <div className="card-body">
                    <div className="log-view mono">
                      {detail.logs.map((log: any) => `${new Date(log.createdAt).toLocaleTimeString()} [${String(log.level).toUpperCase()}] ${log.message}`).join("\n")}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="card card-pad"><p className="muted small">Execution not found or not accessible in this workspace.</p></div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel execution?"
        message="Queued or running work will be marked cancelled. External operations that already completed are not reversed."
        confirmLabel="Cancel execution"
        busy={cancelling}
        onCancel={() => setCancelOpen(false)}
        onConfirm={cancelExecution}
      />
    </Shell>
  );
}


export default function ExecutionsPage() {
  return <Suspense fallback={<div className="main">Loading…</div>}><ExecutionsInner /></Suspense>;
}
