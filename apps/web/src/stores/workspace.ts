"use client";
import { create } from "zustand";

interface WorkspaceState {
  workspaceId: string | null;
  workspaceName: string | null;
  setWorkspace: (id: string, name: string) => void;
  clear: () => void;
  hydrate: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  workspaceId: null,
  workspaceName: null,
  setWorkspace: (id, name) => {
    if (typeof window !== "undefined") window.localStorage.setItem("ff_workspace", JSON.stringify({ id, name }));
    set({ workspaceId: id, workspaceName: name });
  },
  clear: () => {
    if (typeof window !== "undefined") window.localStorage.removeItem("ff_workspace");
    set({ workspaceId: null, workspaceName: null });
  },
  hydrate: () => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem("ff_workspace");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.id) set({ workspaceId: parsed.id, workspaceName: parsed.name ?? null });
      }
    } catch { /* ignore */ }
  }
}));
