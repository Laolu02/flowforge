"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageLoader } from "@/components/ui";
import { BrandLogo } from "@/components/BrandLogo";
import type { Workspace } from "@/lib/types";
import { api } from "@/lib/api";
import { useWorkspaceStore } from "@/stores/workspace";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: "grid" },
  { href: "/workflows", label: "Workflows", icon: "flow" },
  { href: "/executions", label: "Executions", icon: "activity" },
  { href: "/integrations", label: "Integrations", icon: "plug" },
  { href: "/templates", label: "Templates", icon: "template" },
  { href: "/assistant", label: "AI Assistant", icon: "spark" },
  { href: "/settings", label: "Settings", icon: "settings" }
] as const;

function Icon({ name }: { name: string }) {
  const common = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "grid": return <svg {...common}><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>;
    case "flow": return <svg {...common}><rect x="3" y="4" width="6" height="5" rx="1"/><rect x="15" y="4" width="6" height="5" rx="1"/><rect x="9" y="15" width="6" height="5" rx="1"/><path d="M6 9v2a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9M12 13v2"/></svg>;
    case "activity": return <svg {...common}><path d="M3 12h4l2.5-7 5 14 2.5-7h4"/></svg>;
    case "plug": return <svg {...common}><path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0V8ZM12 16v5"/></svg>;
    case "template": return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11"/></svg>;
    case "spark": return <svg {...common}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></svg>;
    case "settings": return <svg {...common}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></svg>;
    case "menu": return <svg {...common}><path d="M4 7h16M4 12h16M4 17h16"/></svg>;
    case "chevron": return <svg {...common}><path d="M6 9l6 6 6-6"/></svg>;
    case "check": return <svg {...common}><path d="M5 12l4 4L19 6"/></svg>;
    default: return null;
  }
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { workspaceId, workspaceName, setWorkspace, hydrate } = useWorkspaceStore();
  const [checked, setChecked] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [userEmail, setUserEmail] = useState<string>("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const workspaceMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!workspaceMenuOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(event.target as Node)) setWorkspaceMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setWorkspaceMenuOpen(false); };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [workspaceMenuOpen]);

  const loadWorkspaces = useCallback(async () => {
    const list = await api<Workspace[]>("/api/workspaces");
    setWorkspaces(list);
    const stored = useWorkspaceStore.getState().workspaceId;
    const current = list.find(w => w.id === stored);
    if (current) setWorkspace(current.id, current.name);
    else if (list[0]) setWorkspace(list[0].id, list[0].name);
    else useWorkspaceStore.getState().clear();
  }, [setWorkspace]);

  useEffect(() => {
    hydrate();
    Promise.all([api<{ user: { email: string } }>("/api/auth/me"), loadWorkspaces()])
      .then(([me]) => { setUserEmail(me.user.email); setChecked(true); })
      .catch(() => router.replace("/login"));
  }, [hydrate, loadWorkspaces, router]);

  useEffect(() => { setMenuOpen(false); }, [pathname]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
  }

  if (!checked) {
    return <PageLoader label="Loading workspace..." />;
  }

  const activeWorkspace = workspaces.find(w => w.id === workspaceId) ?? null;
  const initials = (activeWorkspace?.name ?? workspaceName ?? "Workspace")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? "")
    .join("") || "W";

  const sidebar = (
    <>
      <div className="brand-row">
        <BrandLogo size="md" variant="light" href="/dashboard" />
        <button className="sidebar-close btn sm on-dark icon" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>✕</button>
      </div>
      <div className="workspace-switcher" ref={workspaceMenuRef}>
        <label>Workspace</label>
        <button
          type="button"
          className="workspace-trigger"
          aria-haspopup="listbox"
          aria-expanded={workspaceMenuOpen}
          onClick={() => setWorkspaceMenuOpen(open => !open)}
        >
          <span className="workspace-avatar">{initials}</span>
          <span className="workspace-trigger-text">
            <strong>{activeWorkspace?.name ?? workspaceName ?? "No workspace"}</strong>
            <span>{activeWorkspace?.role ? `${activeWorkspace.role[0]}${activeWorkspace.role.slice(1).toLowerCase()}` : "Current workspace"}</span>
          </span>
          <span className="select-chevron"><Icon name="chevron" /></span>
        </button>
        {workspaceMenuOpen && (
          <div className="workspace-menu" role="listbox" aria-label="Workspaces">
            <div className="workspace-menu-label">Your workspaces</div>
            {workspaces.length === 0 && <div className="workspace-menu-empty">No workspaces yet</div>}
            {workspaces.map(ws => {
              const active = ws.id === workspaceId;
              const wsInitials = ws.name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() ?? "").join("") || "W";
              return (
                <button
                  key={ws.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`workspace-menu-item ${active ? "active" : ""}`}
                  onClick={() => { setWorkspace(ws.id, ws.name); setWorkspaceMenuOpen(false); }}
                >
                  <span className="workspace-avatar">{wsInitials}</span>
                  <span className="workspace-menu-text">
                    <strong>{ws.name}</strong>
                    <span>{ws.role ? `${ws.role[0]}${ws.role.slice(1).toLowerCase()}` : "Member"}</span>
                  </span>
                  {active && <span className="workspace-check"><Icon name="check" /></span>}
                </button>
              );
            })}
            <div className="workspace-menu-divider" />
            <Link href="/settings" className="workspace-menu-link" onClick={() => setWorkspaceMenuOpen(false)}>Create workspace</Link>
            <Link href="/settings" className="workspace-menu-link" onClick={() => setWorkspaceMenuOpen(false)}>Manage workspaces</Link>
          </div>
        )}
      </div>
      <nav className="nav" aria-label="Main navigation">
        <div className="nav-label">Workspace</div>
        {NAV.map(item => (
          <Link key={item.href} href={item.href} className={pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href)) ? "active" : ""}>
            <Icon name={item.icon} /> {item.label}
          </Link>
        ))}
      </nav>
      <div className="sidebar-foot">
        <div className="account" title={userEmail}>{userEmail || workspaceName}</div>
        <button className="btn sm on-dark" onClick={logout}>Sign out</button>
      </div>
    </>
  );

  return (
    <div className="app-shell">
      <div className="mobile-topbar">
        <BrandLogo size="sm" variant="light" href="/dashboard" showTagline={false} />
        <div className="mobile-topbar-right">
          {activeWorkspace && <span className="mobile-workspace-chip" title={activeWorkspace.name}>{activeWorkspace.name}</span>}
          <button className="btn sm on-dark icon mobile-menu-btn" aria-label="Open navigation" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
        </div>
      </div>
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? "open" : ""}`} aria-label="Sidebar">{sidebar}</aside>
      <main className="main" key={workspaceId ?? "no-workspace"}>{children}</main>
    </div>
  );
}
