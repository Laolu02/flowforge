"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ReactFlow, Background, Controls, MiniMap, Handle, Position, addEdge,
  useNodesState, useEdgesState, type Node, type Edge, type Connection
} from "@xyflow/react";
import { NODE_CATALOG } from "@flowforge/node-definitions";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/api";
import { PageLoader, StatusBadge } from "@/components/ui";
import { useWorkspaceStore } from "@/stores/workspace";

const CATEGORY_COLOR: Record<string, string> = {
  trigger: "#368a80",
  action: "#172b3a",
  condition: "#2f7a5b",
  transform: "#65757d",
  control: "#65757d"
};

const CATEGORY_LABEL: Record<string, string> = {
  trigger: "Triggers",
  action: "Actions",
  condition: "Conditions",
  transform: "Transformations",
  control: "Control"
};

const DEFAULT_CONFIGS: Record<string, Record<string, unknown>> = {
  "trigger.webhook": { provider: "internal" },
  "trigger.manual": {},
  "action.http": { method: "GET", url: "https://api.example.com/endpoint", headers: { Accept: "application/json" }, timeoutMs: 15000 },
  "action.stripe": { operation: "verifyPayment", paymentReference: "{{trigger.paymentReference}}" },
  "action.paypal": { operation: "verifyPayment", paymentReference: "{{trigger.paymentReference}}" },
  "action.email": { to: "{{trigger.email}}", subject: "Notification", html: "<p>Update from your workflow.</p>" },
  "action.calendar": { operation: "listEvents", calendarId: "primary", maxResults: 10 },
  "action.inventory": { operation: "list", path: "/items" },
  "action.purchase": { operation: "simulatePurchase", merchant: "Approved Supplier", amount: 1000, currency: "USD", requireApproval: true },
  "condition.if": { left: "{{trigger.status}}", operator: "equals", right: "completed" },
  "transform.map": { mappings: { value: "{{trigger}}" } },
  "control.delay": { durationMs: 60000 }
};

function FlowNode({ data, selected }: any) {
  const category = String(data.nodeType ?? "").split(".")[0] ?? "action";
  const isCondition = data.nodeType === "condition.if";
  const color = CATEGORY_COLOR[category] ?? "#172b3a";
  return (
    <div className={`node-card ${selected ? "selected" : ""}`} style={{ borderLeft: `3px solid ${color}` }}>
      <Handle type="target" position={Position.Left} className="handle" />
      <div className="node-type" style={{ color }}>{data.nodeType}</div>
      <div className="node-name">{data.label}</div>
      <div className="node-meta">{isCondition ? "Routes true / false" : data.nodeType?.startsWith("trigger") ? "Entry point" : "Workflow step"}</div>
      {isCondition ? (
        <>
          <Handle type="source" id="true" position={Position.Right} style={{ top: "34%", background: "#2f7a5b" }} className="handle" />
          <Handle type="source" id="false" position={Position.Right} style={{ top: "68%", background: "#a9483d" }} className="handle" />
          <span className="handle-label" style={{ right: 12, top: "26%" }}>True</span>
          <span className="handle-label" style={{ right: 12, top: "60%" }}>False</span>
        </>
      ) : (
        <Handle type="source" position={Position.Right} className="handle" />
      )}
    </div>
  );
}

const nodeTypes = { flowNode: FlowNode };

function toFlow(spec: any): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = (spec.nodes ?? []).map((n: any, index: number) => ({
    id: n.id,
    type: "flowNode",
    position: n.position ?? { x: 80 + (index % 3) * 260, y: 90 + Math.floor(index / 3) * 160 },
    data: { label: n.name, nodeType: n.type }
  }));
  const edges: Edge[] = (spec.edges ?? []).map((e: any) => ({
    id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle,
    label: e.sourceHandle ?? undefined,
    style: { stroke: e.sourceHandle === "false" ? "#a9483d" : e.sourceHandle === "true" ? "#2f7a5b" : "#879399", strokeWidth: 1.6 }
  }));
  return { nodes, edges };
}

function fromFlow(baseSpec: any, nodes: Node[], edges: Edge[]) {
  return {
    ...baseSpec,
    nodes: baseSpec.nodes.map((n: any) => {
      const flowNode = nodes.find(fn => fn.id === n.id);
      return { ...n, position: flowNode ? { x: Math.round(flowNode.position.x), y: Math.round(flowNode.position.y) } : n.position };
    }),
    edges: edges.map(e => ({ id: e.id, source: e.source, target: e.target, ...(e.sourceHandle ? { sourceHandle: e.sourceHandle } : {}) }))
  };
}


const SAMPLE_TRIGGER_VALUES: Record<string, unknown> = {
  email: "customer@example.com",
  customerEmail: "customer@example.com",
  customer_email: "customer@example.com",
  firstName: "Ada",
  lastName: "Okafor",
  name: "Ada Okafor",
  company: "Example Co",
  leadId: "LEAD-100",
  score: 82,
  amount: 4999,
  currency: "USD",
  paymentReference: "pi_demo_123",
  payment_reference: "pi_demo_123",
  status: "completed",
  provider: "internal",
  quantity: 6,
  threshold: 10,
  sku: "SKU-42",
  ticketId: "T-100",
  priority: "high",
  subject: "Sample subject"
};

function inferTriggerSample(spec: any): Record<string, unknown> {
  const text = JSON.stringify(spec?.nodes ?? []);
  const fields = [...new Set([...text.matchAll(/\{\{\s*trigger\.([a-zA-Z0-9_.-]+)\s*\}\}/g)].map(m => m[1]!))];
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const parts = field.split(".");
    let cursor = payload;
    parts.forEach((part, index) => {
      if (index === parts.length - 1) {
        if (!(part in cursor)) cursor[part] = SAMPLE_TRIGGER_VALUES[part] ?? "sample";
      } else {
        if (!cursor[part] || typeof cursor[part] !== "object") cursor[part] = {};
        cursor = cursor[part] as Record<string, unknown>;
      }
    });
  }
  return payload;
}

function parseScalar(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed === "null") return null;
  if (trimmed !== "" && !Number.isNaN(Number(trimmed))) return Number(trimmed);
  return text;
}

function JsonField({ label, value, onChange, helper }: { label: string; value: unknown; onChange: (v: unknown) => void; helper?: string }) {
  const [text, setText] = useState(() => JSON.stringify(value ?? {}, null, 2));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setText(JSON.stringify(value ?? {}, null, 2)); setError(null); }, [label]);
  return (
    <div className="field">
      <label>{label}</label>
      <textarea
        className="mono"
        value={text}
        spellCheck={false}
        onChange={e => {
          const next = e.target.value;
          setText(next);
          try { const parsed = JSON.parse(next); setError(null); onChange(parsed); }
          catch { setError("Enter valid JSON"); }
        }}
      />
      {error ? <span className="helper" style={{ color: "var(--danger)" }}>{error}</span> : helper ? <span className="helper">{helper}</span> : null}
    </div>
  );
}

function StaleIntegrationNote({ integrationId, integrations }: { integrationId: unknown; integrations: any[] }) {
  if (typeof integrationId !== "string" || !integrationId) return null;
  if (integrations.some(i => i.id === integrationId)) return null;
  return <span className="helper" style={{ color: "var(--warning)" }}>This saved connection no longer exists. The workspace default for this provider will be used at run time; select a current connection to update the draft.</span>;
}

function NodeConfigForm({ node, integrations, onChange }: { node: any; integrations: any[]; onChange: (config: Record<string, unknown>) => void }) {
  const config: Record<string, unknown> = node.config ?? {};
  const set = (key: string, value: unknown) => onChange({ ...config, [key]: value });
  const integrationOptions = (provider?: string) => (
    <>
      <option value="">Workspace default{provider ? ` (${provider})` : ""}</option>
      {integrations.filter(i => !provider || i.provider === provider).map(i => <option key={i.id} value={i.id}>{i.name} ({i.provider})</option>)}
    </>
  );

  if (node.type === "trigger.webhook") {
    return (
      <div className="stack-sm">
        <div className="field"><label>Event source</label><select value={String(config.provider ?? "internal")} onChange={e => set("provider", e.target.value)}><option value="internal">Internal webhook</option><option value="stripe">Stripe</option><option value="paypal">PayPal</option><option value="manual">Manual</option></select></div>
        <div className="field"><label>Connected integration</label><select value={String(config.integrationId ?? "")} onChange={e => set("integrationId", e.target.value || undefined)}>{integrationOptions()}</select><span className="helper">Optional. Provider webhooks match the integration automatically.</span></div>
        {typeof config.webhookId === "string" && <div className="field"><label>Webhook path</label><input readOnly className="mono" value={`/api/webhooks/nexusai/${config.webhookId}`} /></div>}
      </div>
    );
  }
  if (node.type === "trigger.manual") {
    return <JsonField label="Sample test payload" value={config.samplePayload ?? {}} onChange={v => set("samplePayload", v)} helper="Used as the default payload when testing this workflow." />;
  }
  if (node.type === "action.http") {
    return (
      <div className="stack-sm">
        <div className="form-row">
          <div className="field"><label>Method</label><select value={String(config.method ?? "GET")} onChange={e => set("method", e.target.value)}>{["GET", "POST", "PUT", "PATCH", "DELETE"].map(m => <option key={m} value={m}>{m}</option>)}</select></div>
          <div className="field"><label>Timeout (ms)</label><input type="number" value={Number(config.timeoutMs ?? 15000)} onChange={e => set("timeoutMs", Number(e.target.value))} /></div>
        </div>
        <div className="field"><label>URL</label><input value={String(config.url ?? "")} onChange={e => set("url", e.target.value)} placeholder="https://api.example.com/resource" /></div>
        <div className="field"><label>Integration</label><select value={String(config.integrationId ?? "")} onChange={e => set("integrationId", e.target.value || undefined)}>{integrationOptions("GENERIC_HTTP")}</select><StaleIntegrationNote integrationId={config.integrationId} integrations={integrations} /></div>
        <JsonField label="Headers" value={config.headers ?? {}} onChange={v => set("headers", v)} />
        <JsonField label="Request body" value={config.body ?? {}} onChange={v => set("body", v)} />
      </div>
    );
  }
  if (node.type === "action.stripe" || node.type === "action.paypal") {
    const isStripe = node.type === "action.stripe";
    const operations = isStripe ? ["verifyPayment", "retrievePaymentIntent", "createCheckoutSession"] : ["verifyPayment", "retrieveOrder", "createOrder"];
    return (
      <div className="stack-sm">
        <div className="field"><label>Operation</label><select value={String(config.operation ?? "verifyPayment")} onChange={e => set("operation", e.target.value)}>{operations.map(o => <option key={o} value={o}>{o}</option>)}</select></div>
        <div className="field"><label>Payment reference</label><input value={String(config.paymentReference ?? "")} onChange={e => set("paymentReference", e.target.value)} placeholder="{{trigger.paymentReference}}" /></div>
        <div className="form-row">
          <div className="field"><label>Amount (minor units)</label><input type="number" value={config.amount === undefined ? "" : Number(config.amount)} onChange={e => set("amount", e.target.value === "" ? undefined : Number(e.target.value))} /></div>
          <div className="field"><label>Currency</label><input value={String(config.currency ?? "")} maxLength={3} onChange={e => set("currency", e.target.value.toUpperCase())} placeholder="USD" /></div>
        </div>
        <div className="field"><label>Integration</label><select value={String(config.integrationId ?? "")} onChange={e => set("integrationId", e.target.value || undefined)}>{integrationOptions(isStripe ? "STRIPE" : "PAYPAL")}</select><StaleIntegrationNote integrationId={config.integrationId} integrations={integrations} /></div>
      </div>
    );
  }
  if (node.type === "action.email") {
    return (
      <div className="stack-sm">
        <div className="field"><label>Integration</label><select value={String(config.integrationId ?? "")} onChange={e => set("integrationId", e.target.value || undefined)}>{integrationOptions("EMAIL")}</select><StaleIntegrationNote integrationId={config.integrationId} integrations={integrations} /></div>
        {!config.integrationId && (
          <div className="field">
            <label>Delivery provider</label>
            <select value={String(config.provider ?? "")} onChange={e => set("provider", e.target.value || undefined)}>
              <option value="">From connection or deployment default</option>
              <option value="resend">Resend</option>
              <option value="sendbyte">SendByte</option>
            </select>
            <span className="helper">Shown only when no connection is selected. A selected Email connection supplies its own provider and key.</span>
          </div>
        )}
        <div className="field"><label>To</label><input value={String(config.to ?? "")} onChange={e => set("to", e.target.value)} placeholder="{{trigger.email}}" /></div>
        <div className="field"><label>Subject</label><input value={String(config.subject ?? "")} onChange={e => set("subject", e.target.value)} /></div>
        <div className="field"><label>HTML body</label><textarea value={String(config.html ?? "")} onChange={e => set("html", e.target.value)} /></div>
        <div className="field"><label>Plain-text body (optional)</label><textarea style={{ minHeight: 60 }} value={String(config.text ?? "")} onChange={e => set("text", e.target.value || undefined)} /></div>
      </div>
    );
  }
  if (node.type === "action.calendar") {
    return (
      <div className="stack-sm">
        <div className="field"><label>Integration</label><select value={String(config.integrationId ?? "")} onChange={e => set("integrationId", e.target.value || undefined)}>{integrationOptions("GOOGLE_CALENDAR")}</select><StaleIntegrationNote integrationId={config.integrationId} integrations={integrations} /></div>
        <div className="field"><label>Operation</label><select value={String(config.operation ?? "listEvents")} onChange={e => set("operation", e.target.value)}><option value="listEvents">List events</option><option value="createEvent">Create event</option></select></div>
        <div className="field"><label>Calendar ID (optional)</label><input value={String(config.calendarId ?? "")} onChange={e => set("calendarId", e.target.value || undefined)} placeholder="primary" /></div>
        {config.operation === "createEvent" ? (
          <>
            <div className="field"><label>Event title</label><input value={String(config.summary ?? "")} onChange={e => set("summary", e.target.value)} /></div>
            <div className="field"><label>Description</label><textarea style={{ minHeight: 60 }} value={String(config.description ?? "")} onChange={e => set("description", e.target.value || undefined)} /></div>
            <div className="form-row">
              <div className="field"><label>Start (ISO)</label><input value={String(config.start ?? "")} onChange={e => set("start", e.target.value)} placeholder="{{trigger.meetingStart}}" /></div>
              <div className="field"><label>End (ISO)</label><input value={String(config.end ?? "")} onChange={e => set("end", e.target.value)} placeholder="{{trigger.meetingEnd}}" /></div>
            </div>
            <div className="field"><label>Time zone (optional)</label><input value={String(config.timeZone ?? "")} onChange={e => set("timeZone", e.target.value || undefined)} placeholder="Africa/Lagos" /></div>
            <div className="field"><label>Attendees (comma-separated emails, optional)</label><input value={Array.isArray(config.attendees) ? config.attendees.join(", ") : ""} onChange={e => set("attendees", e.target.value.split(",").map(x => x.trim()).filter(Boolean))} /></div>
          </>
        ) : (
          <>
            <div className="field"><label>Search text (optional)</label><input value={String(config.q ?? "")} onChange={e => set("q", e.target.value || undefined)} /></div>
            <div className="form-row">
              <div className="field"><label>From (ISO, optional)</label><input value={String(config.timeMin ?? "")} onChange={e => set("timeMin", e.target.value || undefined)} /></div>
              <div className="field"><label>To (ISO, optional)</label><input value={String(config.timeMax ?? "")} onChange={e => set("timeMax", e.target.value || undefined)} /></div>
            </div>
            <div className="field"><label>Maximum results</label><input type="number" min={1} max={50} value={Number(config.maxResults ?? 10)} onChange={e => set("maxResults", Number(e.target.value))} /></div>
          </>
        )}
      </div>
    );
  }
  if (node.type === "action.inventory") {
    return (
      <div className="stack-sm">
        <div className="field"><label>Inventory HTTP integration</label><select value={String(config.integrationId ?? "")} onChange={e => set("integrationId", e.target.value || undefined)}>{integrationOptions("GENERIC_HTTP")}</select><StaleIntegrationNote integrationId={config.integrationId} integrations={integrations} /></div>
        <div className="field"><label>Operation</label><select value={String(config.operation ?? "list")} onChange={e => set("operation", e.target.value)}><option value="list">List items</option><option value="get">Get item</option><option value="create">Create item</option><option value="update">Update item</option></select></div>
        <div className="field"><label>Resource path</label><input value={String(config.path ?? "")} onChange={e => set("path", e.target.value || undefined)} placeholder="/items" /></div>
        {(config.operation === "get" || config.operation === "update") && <div className="field"><label>Item ID</label><input value={String(config.itemId ?? "")} onChange={e => set("itemId", e.target.value || undefined)} /></div>}
        <JsonField label="Query parameters" value={config.query ?? {}} onChange={v => set("query", v)} />
        {config.operation !== "list" && config.operation !== "get" && <JsonField label="Request body" value={config.body ?? {}} onChange={v => set("body", v)} />}
      </div>
    );
  }
  if (node.type === "action.purchase") {
    return (
      <div className="stack-sm">
        <div className="field"><label>Stripe Issuing integration</label><select value={String(config.integrationId ?? "")} onChange={e => set("integrationId", e.target.value || undefined)}>{integrationOptions("STRIPE_ISSUING")}</select><StaleIntegrationNote integrationId={config.integrationId} integrations={integrations} /></div>
        <div className="field"><label>Operation</label><select value={String(config.operation ?? "simulatePurchase")} onChange={e => set("operation", e.target.value)}><option value="simulatePurchase">Make test-mode purchase</option><option value="createVirtualCard">Create virtual card</option></select></div>
        <label className="row small" style={{ cursor: "pointer" }}><input type="checkbox" style={{ width: "auto" }} checked={config.requireApproval !== false} onChange={e => set("requireApproval", e.target.checked)} /> Require approval before execution</label>
        {config.operation === "createVirtualCard" ? (
          <>
            <div className="field"><label>Cardholder ID (optional if stored in connection)</label><input value={String(config.cardholderId ?? "")} onChange={e => set("cardholderId", e.target.value || undefined)} placeholder="ich_…" /></div>
            <div className="field"><label>Currency</label><input value={String(config.currency ?? "USD")} maxLength={3} onChange={e => set("currency", e.target.value.toUpperCase())} /></div>
          </>
        ) : (
          <>
            <div className="field"><label>Merchant</label><input value={String(config.merchant ?? "")} onChange={e => set("merchant", e.target.value)} /></div>
            <div className="form-row">
              <div className="field"><label>Amount (minor units)</label><input type="number" min={1} value={config.amount === undefined ? "" : Number(config.amount)} onChange={e => set("amount", e.target.value === "" ? undefined : Number(e.target.value))} /></div>
              <div className="field"><label>Currency</label><input value={String(config.currency ?? "USD")} maxLength={3} onChange={e => set("currency", e.target.value.toUpperCase())} /></div>
            </div>
            <div className="field"><label>Description</label><input value={String(config.description ?? "")} onChange={e => set("description", e.target.value || undefined)} /></div>
            <div className="field"><label>Card ID (optional if stored in connection)</label><input value={String(config.cardId ?? "")} onChange={e => set("cardId", e.target.value || undefined)} placeholder="ic_…" /></div>
            <span className="helper">Test-mode Stripe keys simulate an Issuing authorization. Live mode requires the issued card at checkout.</span>
          </>
        )}
      </div>
    );
  }
  if (node.type === "condition.if") {
    const operators = ["equals", "notEquals", "contains", "exists", "notExists", "gt", "gte", "lt", "lte"];
    const rightText = typeof config.right === "object" ? JSON.stringify(config.right) : String(config.right ?? "");
    return (
      <div className="stack-sm">
        <div className="field"><label>Left value or expression</label><input value={String(config.left ?? "")} onChange={e => set("left", e.target.value)} placeholder="{{trigger.status}}" /></div>
        <div className="field"><label>Operator</label><select value={String(config.operator ?? "equals")} onChange={e => set("operator", e.target.value)}>{operators.map(o => <option key={o} value={o}>{o}</option>)}</select></div>
        {!["exists", "notExists"].includes(String(config.operator ?? "equals")) && (
          <div className="field"><label>Right value</label><input value={rightText} onChange={e => set("right", parseScalar(e.target.value))} placeholder="completed" /><span className="helper">True and false outputs are available on the canvas.</span></div>
        )}
      </div>
    );
  }
  if (node.type === "transform.map") {
    return <JsonField label="Mappings" value={config.mappings ?? {}} onChange={v => set("mappings", v)} helper='Map output fields to expressions like {{trigger.email}} or {{nodes.id.output.status}}.' />;
  }
  if (node.type === "control.delay") {
    return <div className="field"><label>Delay duration (ms)</label><input type="number" min={0} value={Number(config.durationMs ?? 60000)} onChange={e => set("durationMs", Number(e.target.value))} /><span className="helper">The worker schedules a delayed continuation instead of staying open.</span></div>;
  }
  return <JsonField label="Configuration" value={config} onChange={v => onChange((v && typeof v === "object" && !Array.isArray(v)) ? v as Record<string, unknown> : {})} />;
}

export default function WorkflowBuilderPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { workspaceId, hydrate } = useWorkspaceStore();
  const [spec, setSpec] = useState<any | null>(null);
  const [meta, setMeta] = useState<any | null>(null);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<Node>([]);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "dirty">("saved");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [rawConfig, setRawConfig] = useState("{}");
  const [rawError, setRawError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [statusKind, setStatusKind] = useState<"info" | "error">("info");
  const [errors, setErrors] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testPayload, setTestPayload] = useState("{}");

  useEffect(() => { hydrate(); }, [hydrate]);

  const load = useCallback(async () => {
    try {
      const data = await api<any>(`/api/workflows/${params.id}`);
      setMeta(data);
      setSpec(data.definition);
      const flow = toFlow(data.definition);
      setFlowNodes(flow.nodes);
      setFlowEdges(flow.edges);
      setDirty(false); setSaveState("saved");
      const wid = data.workflow?.workspaceId;
      if (wid) {
        const ints = await api<any[]>(`/api/integrations?workspaceId=${wid}`).catch(() => []);
        setIntegrations(ints);
      }
    } catch (err) { setStatus(err instanceof Error ? err.message : "Failed to load workflow"); setStatusKind("error"); }
  }, [params.id, setFlowEdges, setFlowNodes]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => { if (spec || meta) setSaveState(dirty ? "dirty" : "saved"); }, [dirty, spec, meta]);

  const selectedNode = useMemo(() => spec?.nodes?.find((n: any) => n.id === selectedId) ?? null, [spec, selectedId]);

  useEffect(() => {
    if (selectedNode) {
      setRawConfig(JSON.stringify(selectedNode.config ?? {}, null, 2));
      setRawError(null);
    }
  }, [selectedNode]);

  const markDirty = useCallback(() => { setDirty(true); }, []);

  const onConnect = useCallback((connection: Connection) => {
    const edge: Edge = {
      id: `e-${connection.source}-${connection.target}-${Date.now()}`,
      source: connection.source!, target: connection.target!,
      sourceHandle: connection.sourceHandle ?? undefined,
      label: connection.sourceHandle ?? undefined,
      style: { stroke: connection.sourceHandle === "false" ? "#a9483d" : connection.sourceHandle === "true" ? "#2f7a5b" : "#879399", strokeWidth: 1.6 }
    };
    setFlowEdges(eds => addEdge(edge, eds));
    markDirty();
  }, [markDirty, setFlowEdges]);

  const onNodesDelete = useCallback((deleted: Node[]) => {
    const ids = new Set(deleted.map(d => d.id));
    setSpec((prev: any) => prev ? { ...prev, nodes: prev.nodes.filter((n: any) => !ids.has(n.id)), edges: prev.edges.filter((e: any) => !ids.has(e.source) && !ids.has(e.target)) } : prev);
    setFlowNodes(nodes => nodes.filter(n => !ids.has(n.id)));
    setFlowEdges(eds => eds.filter(e => !ids.has(e.source) && !ids.has(e.target)));
    if (selectedId && ids.has(selectedId)) setSelectedId(null);
    markDirty();
  }, [markDirty, selectedId, setFlowEdges, setFlowNodes]);

  const onEdgesDelete = useCallback((deleted: Edge[]) => {
    const ids = new Set(deleted.map(d => d.id));
    setSpec((prev: any) => prev ? { ...prev, edges: prev.edges.filter((e: any) => !ids.has(e.id)) } : prev);
    markDirty();
  }, [markDirty]);

  function currentSpec() {
    return spec ? fromFlow(spec, flowNodes, flowEdges) : null;
  }

  function updateNodeConfig(nodeId: string, config: Record<string, unknown>) {
    setSpec((prev: any) => prev ? { ...prev, nodes: prev.nodes.map((n: any) => n.id === nodeId ? { ...n, config } : n) } : prev);
    markDirty();
  }

  function updateNodeName(nodeId: string, name: string) {
    setSpec((prev: any) => prev ? { ...prev, nodes: prev.nodes.map((n: any) => n.id === nodeId ? { ...n, name } : n) } : prev);
    setFlowNodes(nodes => nodes.map(n => n.id === nodeId ? { ...n, data: { ...n.data, label: name } } : n));
    markDirty();
  }

  function addNode(type: string) {
    if (!spec) return;
    const entry = NODE_CATALOG.find(n => n.type === type);
    if (!entry) return;
    const suffix = type.split(".").pop() ?? "node";
    const id = `${suffix}_${Date.now().toString(36)}`;
    const count = spec.nodes.length;
    const node = {
      id, type: entry.type, name: entry.label,
      config: { ...(DEFAULT_CONFIGS[type] ?? {}) },
      position: { x: 80 + (count % 3) * 260, y: 90 + Math.floor(count / 3) * 150 }
    };
    setSpec((prev: any) => ({ ...prev, nodes: [...prev.nodes, node] }));
    setFlowNodes(nodes => [...nodes, { id, type: "flowNode", position: node.position, data: { label: node.name, nodeType: node.type } }]);
    setSelectedId(id);
    markDirty();
  }

  function removeSelectedNode() {
    if (!selectedId) return;
    onNodesDelete([{ id: selectedId } as Node]);
  }

  function applyRawConfig() {
    if (!selectedNode) return;
    try {
      const parsed = JSON.parse(rawConfig);
      updateNodeConfig(selectedNode.id, parsed);
      setRawError(null);
      setStatus("Node configuration updated");
      setStatusKind("info");
    } catch {
      setRawError("Enter valid JSON");
    }
  }

  function flash(message: string, kind: "info" | "error" = "info") {
    setStatus(message); setStatusKind(kind);
  }

  async function persistDraft(): Promise<any | null> {
    if (!spec) return null;
    const definition = currentSpec();
    const result = await api<any>(`/api/workflows/${params.id}`, {
      method: "PATCH", body: JSON.stringify({ name: definition.name, description: definition.description, definition })
    });
    setSpec(result.definition ?? definition);
    setDirty(false);
    return result.definition ?? definition;
  }

  async function save() {
    setBusy(true); setErrors([]); setStatus(null);
    try { await persistDraft(); flash("Draft saved"); }
    catch (err: any) { flash(err instanceof Error ? err.message : "Save failed", "error"); setErrors(err?.apiError?.details ?? []); }
    finally { setBusy(false); }
  }

  async function validate() {
    setBusy(true); setErrors([]); setStatus(null);
    try {
      const result = await api<any>(`/api/workflows/${params.id}/validate`, { method: "POST", body: JSON.stringify({ definition: currentSpec() }) });
      setErrors(result.errors ?? []);
      flash(result.valid ? "Graph is valid and ready to publish" : "Validation found issues", result.valid ? "info" : "error");
    } catch (err: any) { flash(err instanceof Error ? err.message : "Validation failed", "error"); setErrors(err?.apiError?.details ?? []); }
    finally { setBusy(false); }
  }

  async function publish() {
    setBusy(true); setErrors([]); setStatus(null);
    try {
      await persistDraft();
      const result = await api<any>(`/api/workflows/${params.id}/publish`, { method: "POST" });
      const webhookPath = result.webhookId ? ` · Webhook: /api/webhooks/nexusai/${result.webhookId}` : "";
      flash(`Published version ${result.version}${webhookPath}`);
      await load();
    } catch (err: any) { flash(err instanceof Error ? err.message : "Publish failed", "error"); setErrors(err?.apiError?.details ?? []); }
    finally { setBusy(false); }
  }

  function openTest() {
    const trigger = spec?.nodes?.find((n: any) => n.id === spec.triggerNodeId);
    const configured = trigger?.config?.samplePayload;
    const sample = configured && typeof configured === "object" && Object.keys(configured).length > 0
      ? configured
      : inferTriggerSample(spec);
    setTestPayload(JSON.stringify(sample, null, 2));
    setTestOpen(true);
  }

  async function runTest() {
    let payload: Record<string, unknown>;
    try { payload = JSON.parse(testPayload); }
    catch { flash("Test payload must be valid JSON", "error"); setTestOpen(false); return; }
    setBusy(true); setErrors([]); setStatus(null);
    try {
      await persistDraft();
      const result = await api<any>(`/api/workflows/${params.id}/test`, { method: "POST", body: JSON.stringify({ payload }) });
      router.push(`/executions?id=${result.executionId}`);
    } catch (err: any) { flash(err instanceof Error ? err.message : "Test launch failed", "error"); setErrors(err?.apiError?.details ?? []); setTestOpen(false); }
    finally { setBusy(false); }
  }

  if (!spec) {
    if (status) {
      return <Shell><div className="card card-pad"><div className="error-box">{status}</div></div></Shell>;
    }
    return <Shell><PageLoader label="Loading workflow builder..." /></Shell>;
  }

  const groupedLibrary = ["trigger", "action", "condition", "transform", "control"].map(category => ({
    category, label: CATEGORY_LABEL[category] ?? category, entries: NODE_CATALOG.filter(n => n.category === category)
  }));

  return (
    <Shell>
      <div className="builder-toolbar">
        <div className="builder-title">
          <Link href="/workflows" className="btn sm ghost">← Workflows</Link>
          <input aria-label="Workflow name" value={spec.name} onChange={e => { setSpec({ ...spec, name: e.target.value }); markDirty(); }} />
          <StatusBadge status={meta?.workflow?.status ?? "DRAFT"} />
          <span className={`save-state ${saveState === "dirty" ? "dirty" : "saved"}`}>{saveState === "dirty" ? "Unsaved changes" : "Saved"}</span>
        </div>
        <div className="row-wrap">
          <button className="btn sm secondary" onClick={validate} disabled={busy}>Validate</button>
          <button className="btn sm secondary" onClick={save} disabled={busy}>Save draft</button>
          <button className="btn sm secondary" onClick={openTest} disabled={busy}>Test run</button>
          <button className="btn sm primary" onClick={publish} disabled={busy}>{meta?.workflow?.activeVersionId ? "Publish new version" : "Publish"}</button>
        </div>
      </div>

      {status && (
        <div className={statusKind === "error" ? "error-box" : "info-box"} style={{ marginBottom: 10 }} role={statusKind === "error" ? "alert" : "status"}>
          {status}
        </div>
      )}
      {errors.length > 0 && (
        <div className="error-box" style={{ marginBottom: 10 }}>
          {errors.map((e: any, i: number) => <div key={i}><strong className="mono">{e.code}</strong> — {e.message}</div>)}
        </div>
      )}

      <div className="editor-layout">
        <aside className="library-panel" aria-label="Node library">
          <div className="panel-head"><h3>Node library</h3><div className="muted xs" style={{ marginTop: 2 }}>Click a node to add it</div></div>
          {groupedLibrary.map(group => group.entries.length > 0 && (
            <div key={group.category} className="library-group">
              <h4>{group.label}</h4>
              {group.entries.map(entry => (
                <button key={entry.type} className="library-item" onClick={() => addNode(entry.type)} title={entry.description}>
                  <strong>{entry.label}</strong>
                  <span>{entry.description}</span>
                </button>
              ))}
            </div>
          ))}
        </aside>

        <div className="canvas-wrap">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => { setSelectedId(node.id); setShowAdvanced(false); }}
            onPaneClick={() => setSelectedId(null)}
            onNodesDelete={onNodesDelete}
            onEdgesDelete={onEdgesDelete}
            nodeTypes={nodeTypes}
            fitView
            deleteKeyCode={["Backspace", "Delete"]}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="rgba(23,43,58,0.16)" gap={22} />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable nodeColor="#368a80" maskColor="rgba(245,242,234,0.65)" />
          </ReactFlow>
          {flowNodes.length === 0 && (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
              <div className="card card-pad" style={{ maxWidth: 320, textAlign: "center", pointerEvents: "auto" }}>
                <h3>Start building</h3>
                <p className="muted small" style={{ marginTop: 4 }}>Add a trigger from the node library, then connect actions, conditions or transformations.</p>
              </div>
            </div>
          )}
        </div>

        <aside className="side-panel" aria-label="Node configuration">
          <div className="side-panel-head">
            <div className="spread">
              <h3>{selectedNode ? "Configure node" : "Workflow details"}</h3>
              {selectedNode && <button className="btn sm ghost" onClick={() => setSelectedId(null)}>Close</button>}
            </div>
          </div>
          <div className="side-panel-body">
            {selectedNode ? (
              <>
                <div className="row-wrap"><span className="badge teal">{selectedNode.type}</span><span className="muted xs mono">{selectedNode.id}</span></div>
                <div className="field"><label htmlFor="node-name">Display name</label><input id="node-name" value={selectedNode.name} onChange={e => updateNodeName(selectedNode.id, e.target.value)} /></div>
                {showAdvanced ? (
                  <>
                    <div className="field"><label htmlFor="raw-config">Raw configuration (JSON)</label><textarea id="raw-config" className="mono" style={{ minHeight: 220 }} value={rawConfig} onChange={e => setRawConfig(e.target.value)} spellCheck={false} /></div>
                    {rawError && <div className="error-box">{rawError}</div>}
                    <button className="btn primary sm" onClick={applyRawConfig}>Apply JSON</button>
                  </>
                ) : (
                  <NodeConfigForm key={selectedNode.id} node={selectedNode} integrations={integrations} onChange={config => updateNodeConfig(selectedNode.id, config)} />
                )}
                <div className="divider" />
                <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                  <button className="btn sm ghost" onClick={() => { setShowAdvanced(!showAdvanced); setRawConfig(JSON.stringify(selectedNode.config ?? {}, null, 2)); setRawError(null); }}>{showAdvanced ? "Use form" : "Advanced JSON"}</button>
                  <button className="btn sm danger" onClick={removeSelectedNode}>Remove node</button>
                </div>
                <p className="muted xs">Expressions use <code>{"{{trigger.field}}"}</code> and <code>{"{{nodes.id.output.field}}"}</code>. No arbitrary code is executed.</p>
              </>
            ) : (
              <>
                <div className="field"><label htmlFor="workflow-desc">Description</label><textarea id="workflow-desc" value={spec.description ?? ""} onChange={e => { setSpec({ ...spec, description: e.target.value }); markDirty(); }} placeholder="What business process does this automate?" /></div>
                <div className="form-row">
                  <div className="field"><label htmlFor="timeout">Timeout (ms)</label><input id="timeout" type="number" value={spec.settings.timeoutMs} onChange={e => { setSpec({ ...spec, settings: { ...spec.settings, timeoutMs: Number(e.target.value) } }); markDirty(); }} /></div>
                  <div className="field"><label htmlFor="attempts">Max attempts</label><input id="attempts" type="number" min={1} max={5} value={spec.settings.maxExecutionAttempts} onChange={e => { setSpec({ ...spec, settings: { ...spec.settings, maxExecutionAttempts: Number(e.target.value) } }); markDirty(); }} /></div>
                </div>
                <div className="divider" />
                <div className="spread"><h3>Nodes ({spec.nodes.length})</h3><span className="muted xs">Click to configure</span></div>
                <div className="stack-sm">
                  {spec.nodes.map((n: any) => (
                    <button key={n.id} className={`node-list-item ${selectedId === n.id ? "active" : ""}`} onClick={() => setSelectedId(n.id)}>
                      <strong className="small">{n.name}</strong>
                      <span className="muted xs mono">{n.type}</span>
                    </button>
                  ))}
                </div>
                <p className="muted xs">Drag nodes to arrange the canvas. Connect outputs on the right of a node to inputs on the left of the next. Condition nodes expose true and false outputs.</p>
              </>
            )}
          </div>
        </aside>
      </div>

      {testOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="test-title" onClick={() => setTestOpen(false)}>
          <div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
            <div><h2 id="test-title">Test run payload</h2><p className="muted small" style={{ marginTop: 4 }}>The draft is saved, then executed once with this trigger payload. You can inspect the run in Executions.</p></div>
            <div className="field"><label htmlFor="test-payload">Trigger payload (JSON)</label><textarea id="test-payload" className="mono" style={{ minHeight: 170 }} value={testPayload} onChange={e => setTestPayload(e.target.value)} spellCheck={false} /></div>
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => setTestOpen(false)} disabled={busy}>Cancel</button>
              <button className="btn primary" onClick={runTest} disabled={busy}>{busy ? "Starting…" : "Start test run"}</button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
