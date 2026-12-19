"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/Shell";
import { ConfirmDialog, EmptyState, PageHeader, PageLoader } from "@/components/ui";
import { api } from "@/lib/api";
import { useWorkspaceStore } from "@/stores/workspace";

export default function SettingsPage() {
  const router = useRouter();
  const { workspaceId, setWorkspace, clear, hydrate } = useWorkspaceStore();
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [me, list] = await Promise.all([api<{ user: any }>("/api/auth/me"), api<any[]>("/api/workspaces")]);
      setUser(me.user); setWorkspaces(list);
      const current = list.find(w => w.id === useWorkspaceStore.getState().workspaceId) ?? list[0];
      if (current) { setWorkspace(current.id, current.name); setRenameValue(current.name); }
      else { clear(); setRenameValue(""); }
    } catch (err) { setError(err instanceof Error ? err.message : "Failed to load settings"); }
    finally { setLoading(false); }
  }, [clear, setWorkspace]);

  useEffect(() => { hydrate(); void load(); }, [hydrate, load]);

  const currentWorkspace = workspaces.find(w => w.id === workspaceId) ?? null;

  function selectWorkspace(id: string) {
    const ws = workspaces.find(w => w.id === id);
    if (ws) { setWorkspace(ws.id, ws.name); setRenameValue(ws.name); }
  }

  async function createWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const ws = await api<any>("/api/workspaces", { method: "POST", body: JSON.stringify({ name: newName.trim() }) });
      setNewName("");
      await load();
      setWorkspace(ws.id, ws.name); setRenameValue(ws.name);
      setNotice("Workspace created and selected.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create workspace"); }
    finally { setBusy(false); }
  }

  async function renameWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId || !renameValue.trim()) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const ws = await api<any>(`/api/workspaces/${workspaceId}`, { method: "PATCH", body: JSON.stringify({ name: renameValue.trim() }) });
      setWorkspace(ws.id, ws.name);
      await load();
      setNotice("Workspace updated.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not rename workspace"); }
    finally { setBusy(false); }
  }

  async function deleteWorkspace() {
    if (!currentWorkspace) return;
    setDeleting(true); setError(null); setNotice(null);
    try {
      await api(`/api/workspaces/${currentWorkspace.id}`, { method: "DELETE" });
      setDeleteOpen(false);
      const remaining = workspaces.filter(w => w.id !== currentWorkspace.id);
      setWorkspaces(remaining);
      if (remaining[0]) { setWorkspace(remaining[0].id, remaining[0].name); setRenameValue(remaining[0].name); }
      else { clear(); setRenameValue(""); }
      setNotice("Workspace deleted.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not delete workspace"); }
    finally { setDeleting(false); }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
  }

  return (
    <Shell>
      <PageHeader eyebrow="Workspace" title="Settings" subtitle="Manage your account, active workspace and workspace access." />
      {error && <div className="error-box" style={{ marginBottom: 12 }} role="alert">{error}</div>}
      {notice && <div className="info-box" style={{ marginBottom: 12 }} role="status">{notice}</div>}

      {loading ? <PageLoader label="Loading workspace settings..." /> : (
        <div className="stack">
          <div className="grid-2" style={{ alignItems: "start" }}>
            <section className="card">
              <div className="card-header"><h2>Workspaces</h2><span className="badge neutral tabular">{workspaces.length}</span></div>
              <div className="card-body stack">
                {workspaces.length === 0 ? (
                  <EmptyState title="No workspaces yet" message="Create a workspace below to begin creating workflows and connections." />
                ) : (
                  <div className="stack-sm">
                    {workspaces.map(ws => (
                      <button key={ws.id} onClick={() => selectWorkspace(ws.id)} className={`node-list-item ${ws.id === workspaceId ? "active" : ""}`} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <span><strong className="small">{ws.name}</strong><span className="muted xs mono" style={{ display: "block" }}>{ws.id}</span></span>
                        <span className="row">{ws.id === workspaceId && <span className="badge teal">SELECTED</span>}{ws.role && <span className="badge neutral">{ws.role}</span>}</span>
                      </button>
                    ))}
                  </div>
                )}
                {currentWorkspace && (
                  <>
                    <div className="divider" />
                    <form className="stack-sm" onSubmit={renameWorkspace}>
                      <div className="field"><label htmlFor="rename-workspace">Rename selected workspace</label><input id="rename-workspace" value={renameValue} onChange={e => setRenameValue(e.target.value)} /></div>
                      <div className="row-wrap"><button className="btn secondary" disabled={busy || !renameValue.trim() || renameValue.trim() === currentWorkspace.name}>{busy ? "Saving…" : "Save name"}</button>
                      {currentWorkspace.role === "OWNER" && <button type="button" className="btn danger" onClick={() => setDeleteOpen(true)}>Delete workspace</button>}
                      </div>
                    </form>
                  </>
                )}
                <div className="divider" />
                <form className="stack-sm" onSubmit={createWorkspace}>
                  <div className="field"><label htmlFor="new-workspace">Create a new workspace</label><input id="new-workspace" value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Customer Operations" /></div>
                  <div><button className="btn primary" disabled={busy || !newName.trim()}>{busy ? "Creating…" : "Create workspace"}</button></div>
                </form>
              </div>
            </section>

            <div className="stack">
              <section className="card">
                <div className="card-header"><h2>Account</h2></div>
                <div className="card-body stack-sm">
                  <div className="field"><label>Email</label><input value={user?.email ?? ""} readOnly /></div>
                  <div className="field"><label>User id</label><input value={user?.id ?? ""} readOnly className="mono" /></div>
                  <div className="divider" />
                  <div><button className="btn secondary" onClick={logout}>Sign out</button></div>
                </div>
              </section>
              <section className="card">
                <div className="card-header"><h2>Security</h2></div>
                <div className="card-body stack-sm">
                  <p className="muted small">Sessions use signed JWTs stored in HTTP-only, SameSite cookies. Integration credentials are encrypted with AES-256-GCM and are never returned to the browser.</p>
                  <p className="muted small">Secrets belong in the server environment or encrypted integration records, never in workflow definitions or <code>NEXT_PUBLIC_*</code> variables.</p>
                </div>
              </section>
            </div>
          </div>

          <section className="card">
            <div className="card-header"><h2>Team access</h2><span className="badge warning">NOT AVAILABLE IN THIS BUILD</span></div>
            <div className="card-body">
              <p className="muted small">Workspace membership and role data are stored by the backend, but inviting, removing or changing team members is not available through the current API. Use workspace switching above to move between workspaces you already belong to.</p>
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={deleteOpen}
        title="Delete workspace?"
        message={`"${currentWorkspace?.name ?? ""}" and all its workflows, versions, executions, integrations and credentials will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete workspace"
        busy={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={deleteWorkspace}
      />
    </Shell>
  );
}
