"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { EmptyState, PageHeader, PageLoader, StatusBadge } from "@/components/ui";
import { api, fmtDate } from "@/lib/api";
import { inferBusinessCategory } from "@/lib/categories";
import { useWorkspaceStore } from "@/stores/workspace";

export default function OverviewPage() {
  const { workspaceId, workspaceName } = useWorkspaceStore();
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [executions, setExecutions] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    if (!workspaceId) { setLoading(false); return; }
    const seq = ++requestSeq.current;
    setLoading(true); setError(null);
    try {
      const [wf, ex, ints] = await Promise.all([
        api<any[]>(`/api/workflows?workspaceId=${workspaceId}`),
        api<any[]>(`/api/executions?workspaceId=${workspaceId}`),
        api<any[]>(`/api/integrations?workspaceId=${workspaceId}`)
      ]);
      if (seq !== requestSeq.current) return;
      setWorkflows(wf); setExecutions(ex); setIntegrations(ints);
    } catch (err) { if (seq === requestSeq.current) setError(err instanceof Error ? err.message : "Failed to load overview"); }
    finally { if (seq === requestSeq.current) setLoading(false); }
  }, [workspaceId]);

  useEffect(() => { void load(); }, [load]);

  const metrics = useMemo(() => ({
    total: workflows.length,
    active: workflows.filter(w => w.status === "ACTIVE").length,
    successful: executions.filter(e => e.status === "COMPLETED").length,
    failed: executions.filter(e => e.status === "FAILED").length
  }), [workflows, executions]);

  const trend = useMemo(() => {
    const days: { key: string; label: string; success: number; failed: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      days.push({ key: d.toDateString(), label: d.toLocaleDateString(undefined, { weekday: "short" }), success: 0, failed: 0 });
    }
    for (const exec of executions) {
      const created = new Date(exec.createdAt);
      const bucket = days.find(d => d.key === new Date(created.getFullYear(), created.getMonth(), created.getDate()).toDateString());
      if (!bucket) continue;
      if (exec.status === "COMPLETED") bucket.success++;
      if (exec.status === "FAILED") bucket.failed++;
    }
    const max = Math.max(1, ...days.map(d => d.success + d.failed));
    return { days, max };
  }, [executions]);

  const frequent = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const exec of executions) {
      const name = exec.workflow?.name ?? "Workflow";
      const current = counts.get(exec.workflowId) ?? { name, count: 0 };
      current.count++; counts.set(exec.workflowId, current);
    }
    return [...counts.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.count - a.count).slice(0, 5);
  }, [executions]);

  const recentExecutions = executions.slice(0, 6);
  const recentWorkflows = [...workflows].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 4);

  if (!workspaceId && !loading) {
    return (
      <Shell>
        <PageHeader eyebrow="Overview" title="Your automation workspace" subtitle="Create a workspace in Settings to start building and monitoring workflows." />
        <div className="card card-pad"><EmptyState title="No workspace selected" message="Every workflow, integration and execution belongs to a workspace. Create your first workspace to get started." action={<Link className="btn primary" href="/settings">Go to Settings</Link>} /></div>
      </Shell>
    );
  }

  return (
    <Shell>
      <PageHeader eyebrow="Overview" title={workspaceName ? `${workspaceName} activity` : "Overview"} subtitle="Real workflow inventory, execution outcomes and connection status for this workspace.">
        <Link className="btn secondary" href="/assistant">Draft with AI</Link>
        <Link className="btn primary" href="/workflows">Create workflow</Link>
      </PageHeader>

      {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}
      {loading ? <PageLoader label="Loading workspace..." /> : (
        <>
          {workflows.length === 0 && executions.length === 0 ? (
            <div className="card card-pad" style={{ marginBottom: 16 }}>
              <EmptyState
                title="Start with your first automation"
                message="Create a workflow from scratch, use a ready-made template, or describe a repetitive process to the AI Assistant. You can test and publish when it is ready."
                action={<div className="row-wrap" style={{ justifyContent: "center" }}><Link className="btn primary" href="/workflows">Create workflow</Link><Link className="btn" href="/templates">Browse templates</Link><Link className="btn" href="/assistant">Open AI Assistant</Link></div>}
              />
            </div>
          ) : (
            <div className="metric-grid">
              <div className="card metric-card"><div className="metric-label">Total workflows</div><div className="metric-value tabular">{metrics.total}</div><div className="metric-meta">{metrics.active} published and active</div></div>
              <div className="card metric-card"><div className="metric-label">Active workflows</div><div className="metric-value tabular">{metrics.active}</div><div className="metric-meta">Ready to run on supported triggers</div></div>
              <div className="card metric-card"><div className="metric-label">Successful executions</div><div className="metric-value tabular">{metrics.successful}</div><div className="metric-meta">Completed with persisted results</div></div>
              <div className="card metric-card"><div className="metric-label">Failed executions</div><div className="metric-value tabular">{metrics.failed}</div><div className="metric-meta">Inspect node errors in Executions</div></div>
            </div>
          )}

          <div className="overview-grid">
            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <div><h2>Execution trends</h2><div className="hint muted small">Last 7 days from persisted execution records</div></div>
                  <div className="legend"><span><i style={{ background: "var(--teal)" }} />Completed</span><span><i style={{ background: "var(--danger)" }} />Failed</span></div>
                </div>
                <div className="card-body">
                  {executions.length === 0 ? (
                    <EmptyState title="No execution history yet" message="Published workflows can be executed manually or through supported triggers. Results will appear here after a run is recorded." />
                  ) : (
                    <div className="chart" role="img" aria-label="Execution counts over the last seven days">
                      {trend.days.map(day => (
                        <div key={day.key} className="chart-col">
                          <div className="chart-bars" title={`${day.success} completed, ${day.failed} failed`}>
                            {day.success > 0 && <div className="chart-bar" style={{ height: `${Math.max(4, (day.success / trend.max) * 100)}%` }} />}
                            {day.failed > 0 && <div className="chart-bar failed" style={{ height: `${Math.max(4, (day.failed / trend.max) * 100)}%` }} />}
                            {day.success === 0 && day.failed === 0 && <div style={{ width: 11, height: 2, background: "var(--border-strong)", borderRadius: 2 }} />}
                          </div>
                          <span className="chart-label">{day.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>Recent workflow activity</h2>
                  <Link href="/executions" className="btn sm secondary">View executions</Link>
                </div>
                {recentExecutions.length === 0 ? (
                  <div className="card-body">
                    <EmptyState title="No activity recorded" message={recentWorkflows.length > 0 ? "Your workflows are saved. Run a test or trigger a published workflow to see activity." : "Create a workflow to start tracking execution activity."} action={<Link href="/workflows" className="btn sm">Go to workflows</Link>} />
                  </div>
                ) : (
                  <div>
                    {recentExecutions.map(exec => (
                      <div key={exec.id} className="list-row">
                        <div style={{ minWidth: 0 }}>
                          <div className="primary-text truncate">{exec.workflow?.name ?? "Workflow"}</div>
                          <div className="secondary-text">Started {fmtDate(exec.createdAt)} · {exec.id.slice(0, 8)}</div>
                        </div>
                        <div className="row">
                          <StatusBadge status={exec.status} />
                          <Link href={`/executions?id=${exec.id}`} className="btn sm secondary">Inspect</Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <h2>Most used workflows</h2>
                  <Link href="/workflows" className="btn sm ghost">All workflows</Link>
                </div>
                {frequent.length === 0 ? (
                  <div className="card-body"><p className="muted small">Execution frequency appears after workflows have run.</p></div>
                ) : (
                  <div>
                    {frequent.map(item => (
                      <div key={item.id} className="list-row">
                        <div style={{ minWidth: 0 }}><div className="primary-text truncate">{item.name}</div><div className="secondary-text">{inferBusinessCategory({ name: item.name })}</div></div>
                        <span className="badge neutral tabular">{item.count} run{item.count === 1 ? "" : "s"}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>Integration status</h2>
                  <Link href="/integrations" className="btn sm ghost">Manage</Link>
                </div>
                {integrations.length === 0 ? (
                  <div className="card-body"><EmptyState title="No connections yet" message="Connect Stripe, PayPal, SendByte Email or a generic HTTP service to use them in workflows." action={<Link href="/integrations" className="btn sm">Connect a service</Link>} /></div>
                ) : (
                  <div>
                    {integrations.slice(0, 6).map(int => (
                      <div key={int.id} className="list-row">
                        <div style={{ minWidth: 0 }}><div className="primary-text truncate">{int.name}</div><div className="secondary-text">{int.provider}</div></div>
                        <span className={`badge dot ${int.isActive ? "active" : "neutral"}`}>{int.isActive ? "ACTIVE" : "INACTIVE"}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {recentWorkflows.length > 0 && (
                <section className="card">
                  <div className="card-header"><h2>Recently updated</h2></div>
                  <div>
                    {recentWorkflows.map(wf => (
                      <div key={wf.id} className="list-row">
                        <div style={{ minWidth: 0 }}><div className="primary-text truncate">{wf.name}</div><div className="secondary-text">Updated {fmtDate(wf.updatedAt)}</div></div>
                        <Link href={`/workflows/${wf.id}`} className="btn sm secondary">Open</Link>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </Shell>
  );
}
