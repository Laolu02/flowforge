# FLOWFORGE
## Technical Architecture & Implementation Blueprint

**Project:** AI-Powered Workflow Automation Platform  
**Frontend:** Next.js + TypeScript  
**Backend:** Node.js + Express + TypeScript  
**Database:** PostgreSQL + Prisma  
**Execution:** BullMQ + Redis  
**AI:** Fireworks AI  
**Payment Integrations:** Stripe and PayPal  
**Workflow Editor:** React Flow (`@xyflow/react`)

---

# 1. Product Overview

FlowForge is an AI-powered workflow automation platform that converts natural-language business instructions into structured, editable and executable workflows.

Users describe an automation requirement. FlowForge interprets the request, selects supported operations, generates a workflow graph, validates the graph, and presents it in a visual editor.

After user approval, the workflow can be published and executed through a deterministic workflow engine.

### Primary user journey

1. User creates a workspace.
2. User describes an automation in natural language.
3. AI analyzes the request and identifies required operations.
4. AI generates a structured workflow specification.
5. Backend validates the specification and graph.
6. Frontend renders the generated workflow in React Flow.
7. User configures nodes and integration credentials.
8. User tests the workflow using sample data.
9. User publishes an immutable workflow version.
10. A webhook or manual trigger starts execution.
11. BullMQ distributes execution jobs to workers.
12. The execution engine runs nodes and persists results.
13. Frontend receives real-time execution updates.

### Product positioning

FlowForge is not an unrestricted AI agent that executes arbitrary code.

It is a controlled workflow automation platform with an AI-assisted planning interface and a deterministic execution runtime.

---

# 2. Architectural Principles

The following principles are mandatory throughout implementation.

1. **AI planning and workflow execution must remain separate.**
2. AI-generated definitions must pass schema and graph validation.
3. Only registered node implementations can execute.
4. Published workflow versions are immutable.
5. PostgreSQL is the source of truth for workflow and execution state.
6. Redis and BullMQ are execution infrastructure, not the primary database.
7. Every node execution must be independently traceable.
8. External operations must use idempotency protections wherever possible.
9. Integration credentials must never be embedded in workflow definitions.
10. All execution and integration operations must enforce workspace authorization.

---

# 3. System Architecture

## 3.1 High-level architecture

The platform consists of six logical subsystems.

### A. Presentation Layer
- Next.js application.
- Workflow dashboard.
- Natural-language workflow composer.
- React Flow visual editor.
- Node configuration panels.
- Execution monitoring interface.
- Integration management interface.

### B. API and Application Layer
- Express API.
- Authentication and authorization.
- Workspace management.
- Workflow CRUD.
- Workflow versioning.
- Integration management.
- Execution orchestration.
- AI generation endpoints.

### C. AI Planning Layer
- Fireworks model client.
- Intent analyzer.
- Requirement extractor.
- Node catalog retrieval.
- Workflow planner.
- Structured specification generator.
- Schema correction and validation feedback.

### D. Workflow Definition Layer
- Versioned workflow specification.
- Node registry.
- Node configuration validation.
- Graph validation.
- Dependency resolution.
- Workflow publishing.

### E. Execution Layer
- Execution manager.
- BullMQ queues.
- Worker processes.
- DAG scheduler.
- Node executor.
- Retry policies.
- Execution context management.

### F. Integration and Persistence Layer
- Stripe adapter.
- PayPal adapter.
- HTTP adapter.
- Email adapter.
- Webhook handling.
- PostgreSQL.
- Redis.
- Credential encryption.

## 3.2 Architecture diagram

```mermaid
flowchart TB
    USER[User] --> WEB[Next.js Frontend]

    WEB --> API[Express API]

    API --> AUTH[Auth and Workspace]
    API --> WF[Workflow Management]
    API --> AI[AI Planning Service]
    API --> EXEC[Execution Manager]
    API --> INT[Integration Manager]

    AI --> FW[Fireworks AI]
    AI --> SCHEMA[Zod Specification Validator]
    SCHEMA --> GRAPH[Graph Validator]
    GRAPH --> WF

    WF --> DB[(PostgreSQL)]

    EXEC --> DB
    EXEC --> OUTBOX[Execution Outbox]
    OUTBOX --> REDIS[(Redis / BullMQ)]

    REDIS --> WORKER[Execution Worker]
    WORKER --> ENGINE[DAG Execution Engine]
    ENGINE --> REGISTRY[Node Registry]

    REGISTRY --> STRIPE[Stripe Adapter]
    REGISTRY --> PAYPAL[PayPal Adapter]
    REGISTRY --> HTTP[HTTP Adapter]
    REGISTRY --> EMAIL[Email Adapter]

    WORKER --> DB
    WORKER --> EVENTS[Execution Events]
    EVENTS --> SSE[Server-Sent Events]
    SSE --> WEB

    INT --> DB
    INT --> SECRETS[Encrypted Credentials]
```

## 3.3 Deployment topology

Deploy the application as separate processes:

- `web`: Next.js frontend.
- `api`: Express application.
- `worker`: BullMQ execution worker.
- `scheduler`: scheduled-trigger and maintenance process.

The API and worker share application modules but run independently.

Do not deploy the execution worker inside the Next.js application process.

---

# 4. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js App Router |
| Language | TypeScript |
| Styling | Tailwind CSS |
| Workflow canvas | @xyflow/react |
| Frontend state | Zustand |
| Server state | TanStack Query |
| Forms | React Hook Form |
| Validation | Zod |
| Backend | Node.js + Express |
| Database | PostgreSQL |
| ORM | Prisma |
| Queue | BullMQ |
| Queue storage | Redis |
| AI | Fireworks API |
| Authentication | Secure session/JWT implementation |
| Realtime | Server-Sent Events |
| Payment | Stripe SDK + PayPal REST API |
| Testing | Vitest + Supertest + Playwright |
| Containers | Docker + Docker Compose |

Use compatible, pinned package versions in the lockfile. Do not independently upgrade framework, Prisma, Redis or BullMQ versions during feature development without running the relevant integration suite.

---

# 5. Repository Structure

Use a monorepo to share contracts and node definitions without duplicating implementation logic.

```text
flowforge/
│
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── (auth)/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── workflows/
│   │   │   │   ├── executions/
│   │   │   │   └── integrations/
│   │   │   │
│   │   │   ├── components/
│   │   │   │   ├── workflow/
│   │   │   │   │   ├── canvas/
│   │   │   │   │   ├── nodes/
│   │   │   │   │   ├── edges/
│   │   │   │   │   ├── panels/
│   │   │   │   │   └── editor-toolbar/
│   │   │   │   ├── execution/
│   │   │   │   ├── integrations/
│   │   │   │   └── ui/
│   │   │   │
│   │   │   ├── features/
│   │   │   │   ├── ai-composer/
│   │   │   │   ├── workflow-editor/
│   │   │   │   └── execution-monitor/
│   │   │   │
│   │   │   ├── hooks/
│   │   │   ├── stores/
│   │   │   ├── lib/
│   │   │   └── types/
│   │   │
│   │   └── package.json
│   │
│   └── server/
│       ├── src/
│       │   ├── modules/
│       │   │   ├── auth/
│       │   │   ├── users/
│       │   │   ├── workspaces/
│       │   │   ├── workflows/
│       │   │   ├── workflow-versions/
│       │   │   ├── ai/
│       │   │   ├── executions/
│       │   │   ├── integrations/
│       │   │   ├── credentials/
│       │   │   └── webhooks/
│       │   │
│       │   ├── engine/
│       │   │   ├── graph/
│       │   │   ├── scheduler/
│       │   │   ├── executor/
│       │   │   ├── context/
│       │   │   ├── registry/
│       │   │   └── policies/
│       │   │
│       │   ├── nodes/
│       │   │   ├── triggers/
│       │   │   ├── actions/
│       │   │   ├── conditions/
│       │   │   ├── transforms/
│       │   │   └── notifications/
│       │   │
│       │   ├── integrations/
│       │   │   ├── stripe/
│       │   │   ├── paypal/
│       │   │   ├── http/
│       │   │   └── email/
│       │   │
│       │   ├── queues/
│       │   ├── events/
│       │   ├── infrastructure/
│       │   ├── middleware/
│       │   ├── shared/
│       │   └── app.ts
│       │
│       ├── prisma/
│       │   ├── schema.prisma
│       │   └── migrations/
│       │
│       ├── tests/
│       └── package.json
│
├── packages/
│   ├── contracts/
│   │   ├── workflow.schema.ts
│   │   ├── node.schema.ts
│   │   ├── execution.schema.ts
│   │   └── api.schema.ts
│   │
│   ├── node-definitions/
│   │   ├── catalog.ts
│   │   ├── definitions/
│   │   └── schemas/
│   │
│   ├── shared/
│   │   ├── constants/
│   │   ├── types/
│   │   └── utilities/
│   │
│   └── tsconfig/
│
├── infrastructure/
│   ├── docker/
│   ├── compose.yaml
│   └── scripts/
│
├── docs/
│   ├── architecture.md
│   ├── workflow-specification.md
│   ├── node-contracts.md
│   ├── execution-lifecycle.md
│   └── api-reference.md
│
├── .env.example
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── README.md
```

### Repository conventions

- `packages/contracts` contains shared schemas and types.
- `packages/node-definitions` contains public node definitions and configuration contracts.
- `apps/server/engine` contains deterministic execution logic.
- `apps/server/modules/ai` contains model interaction and workflow planning.
- `apps/server/integrations` contains provider-specific API adapters.
- Frontend components must not implement execution logic.
- Worker code must not depend on frontend packages.

---

# 6. Workflow Specification

## 6.1 Canonical workflow model

Use a versioned JSON workflow specification.

A workflow contains:

- Metadata.
- Trigger definition.
- Nodes.
- Connections.
- Configuration.
- Execution policies.

React Flow node coordinates and visual styling are presentation metadata. They must not determine execution order.

The graph structure is the execution source of truth.

## 6.2 Zod workflow specification

Create `packages/contracts/workflow.schema.ts`.

```typescript
import { z } from "zod";

export const WorkflowNodeType = z.enum([
  "trigger.webhook",
  "trigger.manual",
  "action.http",
  "action.stripe",
  "action.paypal",
  "action.email",
  "condition.if",
  "transform.map",
  "control.delay"
]);

export const WorkflowNodeSchema = z.object({
  id: z.string().min(1).max(100),
  type: WorkflowNodeType,
  name: z.string().min(1).max(120),

  config: z.record(z.string(), z.unknown()),

  position: z.object({
    x: z.number(),
    y: z.number()
  }).optional(),

  retry: z.object({
    maxAttempts: z.number().int().min(1).max(5),
    backoffMs: z.number().int().min(100)
  }).optional()
});

export const WorkflowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string(),
  target: z.string(),

  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional()
});

export const WorkflowSpecSchema = z.object({
  schemaVersion: z.literal(1),

  name: z.string().min(1).max(150),
  description: z.string().max(1000).optional(),

  triggerNodeId: z.string(),

  nodes: z.array(WorkflowNodeSchema).min(1).max(50),

  edges: z.array(WorkflowEdgeSchema).max(100),

  settings: z.object({
    timeoutMs: z.number().int().min(1000).max(3600000),
    maxExecutionAttempts: z.number().int().min(1).max(5)
  })
}).strict();

export type WorkflowSpec =
  z.infer<typeof WorkflowSpecSchema>;
```

This schema validates the structural shape only.

A second validation stage must verify that:

1. Every node ID is unique.
2. Every edge references existing nodes.
3. There is exactly one supported trigger entry point for the MVP.
4. The trigger node ID references that trigger.
5. No unsupported node types are present.
6. The graph contains no cycles.
7. Every non-trigger node is reachable.
8. Conditional nodes have valid output handles.
9. Required node configuration is valid.
10. The graph has no invalid disconnected execution branches.

Use node-specific Zod configuration schemas for deeper validation. Do not accept arbitrary configuration objects just because the outer workflow schema passes.

## 6.3 Graph validation

Implement:

```text
engine/graph/
├── graph-validator.ts
├── cycle-detector.ts
├── reachability-validator.ts
├── dependency-resolver.ts
└── graph-errors.ts
```

Use a directed graph representation and Kahn's algorithm or depth-first search for cycle detection.

Graph validation must run:

- After AI generation.
- After frontend workflow edits.
- Before testing.
- Before publishing.
- Before execution as a final integrity check.

---

# 7. Node Contracts

Every executable node must implement a common interface.

Create `engine/executor/node.contract.ts`.

```typescript
import { z } from "zod";

export interface NodeExecutionContext {
  executionId: string;
  workflowId: string;
  workspaceId: string;
  nodeId: string;

  input: Record<string, unknown>;

  triggerData: Record<string, unknown>;

  previousOutputs: Record<
    string,
    Record<string, unknown>
  >;

  credentials: CredentialResolver;

  abortSignal: AbortSignal;
}

export interface NodeExecutionResult {
  status: "success" | "skipped";

  output: Record<string, unknown>;

  metadata?: Record<string, unknown>;
}

export interface NodeDefinition<TConfig = unknown> {
  type: string;

  configSchema: z.ZodType<TConfig>;

  inputSchema: z.ZodType;

  outputSchema: z.ZodType;

  execute(
    context: NodeExecutionContext,
    config: TConfig
  ): Promise<NodeExecutionResult>;
}

export interface CredentialResolver {
  resolve(
    credentialId: string,
    expectedProvider: string
  ): Promise<ResolvedCredential>;
}

export interface ResolvedCredential {
  provider: string;
  secrets: Record<string, string>;
}
```

The `NodeDefinition` registry is the only permitted execution mechanism.

Each node must define its configuration schema, input schema, output schema and execution implementation.

### Initial node catalog

| Node | Type | Purpose |
|---|---|---|
| Webhook trigger | `trigger.webhook` | Receives external events |
| Manual trigger | `trigger.manual` | Starts a test or manual run |
| HTTP request | `action.http` | Makes an authorized HTTP request |
| Stripe action | `action.stripe` | Performs supported Stripe operations |
| PayPal action | `action.paypal` | Performs supported PayPal operations |
| Email action | `action.email` | Sends email notifications |
| Condition | `condition.if` | Controls true/false branches |
| Transform | `transform.map` | Maps and normalizes data |
| Delay | `control.delay` | Pauses execution until a scheduled continuation |

### Node execution rules

- Every node executes through a registered implementation.
- Node configuration is validated before execution.
- Inputs are resolved through a controlled expression resolver.
- Outputs must pass the node's output schema.
- Exceptions must be normalized into typed execution errors.
- External calls must have explicit timeouts.
- Secrets must be resolved at runtime, never generated by AI.
- A node must not be able to modify another node's persisted execution state directly.

### Data mapping

Support controlled references such as:

```text
{{trigger.amount}}
{{nodes.verify_payment.output.status}}
{{nodes.customer_lookup.output.email}}
```

Build a dedicated expression resolver.

Do not use `eval`, `new Function` or arbitrary JavaScript execution for expression evaluation.

---

# 8. Stripe and PayPal Integration Architecture

Stripe and PayPal should be implemented as provider adapters, not embedded directly into the workflow engine.

## 8.1 Provider adapter contract

```typescript
export interface PaymentProviderAdapter {
  provider: "stripe" | "paypal";

  verifyWebhook(
    rawBody: Buffer,
    headers: Record<string, string>,
    credential: ResolvedCredential
  ): Promise<VerifiedWebhookEvent>;

  verifyPayment(
    paymentReference: string,
    credential: ResolvedCredential
  ): Promise<PaymentVerificationResult>;
}
```

The concrete adapter should also expose explicitly supported operations, such as retrieving payment details and creating a checkout session, through provider-specific methods.

## 8.2 Stripe

Initial capabilities:

- Verify Stripe webhook signatures.
- Receive successful checkout events.
- Retrieve payment intent details.
- Create checkout sessions in sandbox mode.
- Normalize payment events.

## 8.3 PayPal

Initial capabilities:

- Verify PayPal webhook authenticity using the provider verification API.
- Receive completed checkout/capture events.
- Retrieve order and capture information.
- Create sandbox checkout orders.
- Normalize payment events.

## 8.4 Normalized payment event

Both providers should produce a shared internal representation:

```typescript
interface NormalizedPaymentEvent {
  provider: "stripe" | "paypal";

  eventId: string;

  paymentReference: string;

  customerReference?: string;

  amount: number;

  currency: string;

  status:
    | "pending"
    | "succeeded"
    | "failed"
    | "refunded";

  occurredAt: string;

  rawEventReference: string;
}
```

Use integer minor currency units for monetary values. Never use floating-point arithmetic for payment amounts.

## 8.5 Webhook security

Webhook endpoints must:

1. Read the original raw request body.
2. Verify provider signatures or authenticity.
3. Validate event type.
4. Deduplicate using provider and event ID.
5. Persist accepted events.
6. Create an execution request.
7. Return a successful acknowledgement only after durable acceptance.

Stripe and PayPal webhook retries must not create duplicate workflow executions.

Payment verification must happen through the provider API where required. Do not trust an event payload alone as proof that a payment is valid.

Do not store card details or sensitive payment credentials.

---

# 9. AI Planning Architecture

The AI subsystem is responsible for converting user intent into a valid workflow definition.

It is not responsible for executing the workflow.

## 9.1 AI pipeline

```mermaid
flowchart TD
    A[User Prompt] --> B[Intent Analysis]
    B --> C[Requirement Extraction]
    C --> D[Node Catalog Retrieval]
    D --> E[Workflow Planning]
    E --> F[Structured JSON Generation]
    F --> G[Zod Validation]
    G --> H{Valid?}
    H -->|No| I[Correction Pass]
    I --> F
    H -->|Yes| J[Graph Validation]
    J --> K{Valid Graph?}
    K -->|No| I
    K -->|Yes| L[Present Draft]
    L --> M[User Approval]
    M --> N[Persist Workflow]
```

## 9.2 AI service boundaries

```text
modules/ai/
├── ai.controller.ts
├── ai.service.ts
├── fireworks.client.ts
├── intent-analyzer.service.ts
├── requirement-extractor.service.ts
├── workflow-planner.service.ts
├── workflow-generator.service.ts
├── correction.service.ts
└── prompts/
    ├── system.prompt.ts
    ├── planning.prompt.ts
    └── generation.prompt.ts
```

## 9.3 AI generation contract

Input:

```typescript
interface GenerateWorkflowInput {
  prompt: string;
  workspaceId: string;
  availableIntegrations: string[];
}
```

Output:

```typescript
interface GenerateWorkflowResult {
  workflow: WorkflowSpec;

  explanation: string;

  assumptions: string[];

  warnings: string[];

  missingInformation: string[];
}
```

The AI must only select from supported nodes and operations.

When an integration is not configured, the AI may propose a workflow containing that integration, but it must identify the missing credential and leave execution disabled until configuration is complete.

The correction service should receive structured validation errors and retry generation a bounded number of times.

Do not allow the model to change system permissions, access credentials or execute tools merely because a generated specification requests it.

## 9.4 Fireworks usage

Use Fireworks for:

- Workflow intent interpretation.
- Requirement extraction.
- Workflow generation.
- Workflow refinement.
- Structured output generation.

Use the Fireworks API through a backend-only client. Never expose API keys to the browser.

Use the appropriate Fireworks model selection and structured output capabilities. Record model, latency, token usage and validation success for evaluation.

The coding agent connected to Fireworks Nexus is a separate development-time concern from the application's model inference integration.

---

# 10. Workflow Execution Engine

This is the most important backend subsystem.

## 10.1 Execution architecture

```text
Execution Manager
       |
       v
Execution Record
       |
       v
Transactional Outbox
       |
       v
BullMQ Queue
       |
       v
Execution Worker
       |
       v
Workflow Runtime
       |
       v
Graph Scheduler
       |
       v
Node Registry
       |
       v
Node Executor
       |
       v
Persist Node Result
       |
       v
Publish Execution Event
```

## 10.2 Execution lifecycle

Execution statuses:

```typescript
type ExecutionStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";
```

Node execution statuses:

```typescript
type NodeExecutionStatus =
  | "PENDING"
  | "RUNNING"
  | "SUCCEEDED"
  | "FAILED"
  | "SKIPPED"
  | "WAITING";
```

## 10.3 Execution sequence

1. Receive a valid trigger.
2. Resolve the published workflow version.
3. Create an execution record.
4. Persist the trigger payload.
5. Write an outbox event in the same database transaction.
6. Outbox dispatcher submits a BullMQ job.
7. Worker claims the job.
8. Runtime loads the immutable workflow definition.
9. Scheduler identifies ready nodes.
10. Node executor validates configuration and inputs.
11. Node implementation performs its operation.
12. Persist output and status.
13. Resolve subsequent dependencies.
14. Repeat until execution completes, waits or fails.
15. Publish execution updates.
16. Persist final execution status.

## 10.4 BullMQ job design

Use one job to start or resume an execution.

```typescript
interface WorkflowExecutionJob {
  executionId: string;
  workflowVersionId: string;
  workspaceId: string;
  correlationId: string;
}
```

Recommended queue:

```typescript
const executionQueue = new Queue(
  "workflow-executions",
  {
    connection: redisConnection
  }
);
```

Use deterministic job identifiers based on execution IDs.

BullMQ jobs should not contain full workflow definitions, credentials or large payloads. The worker retrieves those from PostgreSQL.

### Important reliability rule

BullMQ provides at-least-once job processing semantics in practice. It does not guarantee exactly-once execution of external side effects.

Therefore:

- PostgreSQL remains the source of truth.
- Persist node state before and after external operations.
- Use stable operation/idempotency keys.
- Use provider-supported idempotency features.
- Deduplicate webhook events.
- Reconcile uncertain external operation outcomes before retrying.
- Make execution resumption safe after process crashes.

Do not simply rerun every node when a worker restarts.

## 10.5 Sequential execution for MVP

For the initial implementation:

- Execute one ready node at a time.
- Resolve dependencies from completed node executions.
- Evaluate condition nodes to determine eligible branches.
- Mark non-selected branches as skipped.
- Persist progress after each node.

This simplifies debugging and ensures predictable execution.

The graph structure can support parallel execution later without redesigning the workflow specification.

## 10.6 Delay nodes

Do not hold a worker open while waiting.

For a delay node:

1. Calculate the resume time.
2. Persist WAITING state.
3. Schedule a delayed BullMQ continuation job.
4. Release the worker.
5. Resume execution when the delayed job is processed.

---

# 11. Database Architecture

Use PostgreSQL with Prisma.

The initial schema must support:

- Users.
- Workspaces.
- Workspace membership.
- Workflows.
- Immutable workflow versions.
- Executions.
- Node executions.
- Execution logs.
- Integrations.
- Credentials.
- Webhook event deduplication.
- Transactional outbox events.

## 11.1 Prisma schema

Create `apps/server/prisma/schema.prisma`.

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum WorkspaceRole {
  OWNER
  ADMIN
  MEMBER
}

enum WorkflowStatus {
  DRAFT
  ACTIVE
  ARCHIVED
}

enum ExecutionStatus {
  QUEUED
  RUNNING
  WAITING
  COMPLETED
  FAILED
  CANCELLED
}

enum NodeExecutionStatus {
  PENDING
  RUNNING
  SUCCEEDED
  FAILED
  SKIPPED
  WAITING
}

enum IntegrationProvider {
  STRIPE
  PAYPAL
  EMAIL
  GENERIC_HTTP
}

enum OutboxStatus {
  PENDING
  PROCESSING
  PUBLISHED
  FAILED
}

model User {
  id          String   @id @default(uuid())
  email       String   @unique
  passwordHash String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  memberships WorkspaceMember[]
}

model Workspace {
  id        String   @id @default(uuid())
  name      String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  members      WorkspaceMember[]
  workflows    Workflow[]
  integrations Integration[]
  credentials  Credential[]
}

model WorkspaceMember {
  id          String        @id @default(uuid())
  workspaceId String
  userId      String
  role        WorkspaceRole @default(MEMBER)
  createdAt   DateTime      @default(now())

  workspace Workspace @relation(
    fields: [workspaceId],
    references: [id],
    onDelete: Cascade
  )

  user User @relation(
    fields: [userId],
    references: [id],
    onDelete: Cascade
  )

  @@unique([workspaceId, userId])
}

model Workflow {
  id              String         @id @default(uuid())
  workspaceId     String
  name            String
  description     String?
  status          WorkflowStatus @default(DRAFT)
  activeVersionId String?
  createdAt       DateTime       @default(now())
  updatedAt       DateTime       @updatedAt

  workspace Workspace @relation(
    fields: [workspaceId],
    references: [id],
    onDelete: Cascade
  )

  versions   WorkflowVersion[]
  executions WorkflowExecution[]

  @@index([workspaceId, status])
}

model WorkflowVersion {
  id         String   @id @default(uuid())
  workflowId String
  version    Int
  definition Json
  checksum   String
  publishedAt DateTime?
  createdAt  DateTime @default(now())

  workflow Workflow @relation(
    fields: [workflowId],
    references: [id],
    onDelete: Cascade
  )

  executions WorkflowExecution[]

  @@unique([workflowId, version])
  @@index([workflowId])
}

model WorkflowExecution {
  id               String          @id @default(uuid())
  workflowId       String
  workflowVersionId String
  workspaceId      String
  status           ExecutionStatus @default(QUEUED)
  triggerPayload   Json
  result           Json?
  error            Json?
  correlationId    String?
  startedAt        DateTime?
  completedAt      DateTime?
  createdAt        DateTime        @default(now())
  updatedAt        DateTime        @updatedAt

  workflow Workflow @relation(
    fields: [workflowId],
    references: [id]
  )

  workflowVersion WorkflowVersion @relation(
    fields: [workflowVersionId],
    references: [id]
  )

  nodeExecutions NodeExecution[]

  @@index([workspaceId, status])
  @@index([workflowId, createdAt])
}

model NodeExecution {
  id          String             @id @default(uuid())
  executionId String
  nodeId      String
  status      NodeExecutionStatus @default(PENDING)
  input       Json?
  output      Json?
  error       Json?
  attempt     Int                @default(0)
  startedAt   DateTime?
  completedAt DateTime?
  createdAt   DateTime           @default(now())
  updatedAt   DateTime           @updatedAt

  execution WorkflowExecution @relation(
    fields: [executionId],
    references: [id],
    onDelete: Cascade
  )

  logs ExecutionLog[]

  @@unique([executionId, nodeId])
  @@index([executionId, status])
}

model ExecutionLog {
  id              String   @id @default(uuid())
  nodeExecutionId String?
  executionId     String
  level           String
  message         String
  metadata        Json?
  createdAt       DateTime @default(now())

  nodeExecution NodeExecution? @relation(
    fields: [nodeExecutionId],
    references: [id],
    onDelete: SetNull
  )

  @@index([executionId, createdAt])
}

model Integration {
  id          String              @id @default(uuid())
  workspaceId String
  provider    IntegrationProvider
  name        String
  credentialId String?
  isActive    Boolean             @default(true)
  createdAt   DateTime            @default(now())
  updatedAt   DateTime            @updatedAt

  workspace Workspace @relation(
    fields: [workspaceId],
    references: [id],
    onDelete: Cascade
  )

  @@index([workspaceId, provider])
}

model Credential {
  id          String              @id @default(uuid())
  workspaceId String
  provider    IntegrationProvider
  name        String
  encryptedData String
  keyVersion  String
  createdAt   DateTime            @default(now())
  updatedAt   DateTime            @updatedAt

  workspace Workspace @relation(
    fields: [workspaceId],
    references: [id],
    onDelete: Cascade
  )
}

model WebhookEvent {
  id          String   @id @default(uuid())
  provider    String
  externalId  String
  workspaceId String
  processedAt DateTime?
  createdAt   DateTime @default(now())

  @@unique([provider, externalId])
  @@index([workspaceId, createdAt])
}

model OutboxEvent {
  id          String      @id @default(uuid())
  eventType   String
  aggregateId String
  payload     Json
  status      OutboxStatus @default(PENDING)
  attempts    Int         @default(0)
  availableAt DateTime    @default(now())
  publishedAt DateTime?
  createdAt   DateTime    @default(now())

  @@index([status, availableAt])
}
```

### Schema implementation notes

1. Use a composite relation or additional database constraint to ensure the active workflow version belongs to its workflow.
2. Add database-level tenant isolation checks through application authorization and, where practical, PostgreSQL row-level security.
3. Store workflow JSON as immutable snapshots.
4. Add credential encryption using authenticated encryption such as AES-256-GCM, with the encryption key supplied outside the database.
5. Add execution retention policies.
6. Use migrations rather than `prisma db push` in production.
7. Never store plaintext provider credentials in execution logs.

---

# 12. API Contracts

All API endpoints must use a consistent response structure.

Success:

```json
{
  "success": true,
  "data": {},
  "meta": {}
}
```

Failure:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Workflow validation failed",
    "details": []
  }
}
```

## 12.1 Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register |
| POST | `/api/auth/login` | Authenticate |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/auth/me` | Current user |

## 12.2 Workspaces

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/workspaces` | Create workspace |
| GET | `/api/workspaces` | List accessible workspaces |
| GET | `/api/workspaces/:id` | Get workspace |
| PATCH | `/api/workspaces/:id` | Update workspace |

## 12.3 AI

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/ai/generate` | Generate workflow |
| POST | `/api/ai/refine` | Refine workflow draft |
| POST | `/api/ai/explain` | Explain workflow |

Generate request:

```json
{
  "prompt": "When Stripe confirms payment, activate the subscription and send a receipt.",
  "workspaceId": "workspace-id"
}
```

Generate response:

```json
{
  "success": true,
  "data": {
    "workflow": {},
    "explanation": "Verifies payment before activation.",
    "assumptions": [],
    "warnings": [],
    "missingInformation": []
  }
}
```

## 12.4 Workflows

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/workflows` | Create draft |
| GET | `/api/workflows` | List workflows |
| GET | `/api/workflows/:id` | Get workflow |
| PATCH | `/api/workflows/:id` | Update draft |
| POST | `/api/workflows/:id/validate` | Validate |
| POST | `/api/workflows/:id/test` | Test with sample payload |
| POST | `/api/workflows/:id/publish` | Publish version |
| POST | `/api/workflows/:id/archive` | Archive |

Publishing must create an immutable WorkflowVersion.

## 12.5 Executions

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/workflows/:id/execute` | Manual execution |
| GET | `/api/executions` | List executions |
| GET | `/api/executions/:id` | Execution details |
| GET | `/api/executions/:id/nodes` | Node results |
| GET | `/api/executions/:id/events` | SSE updates |
| POST | `/api/executions/:id/cancel` | Cancel execution |

## 12.6 Integrations

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/integrations` | List connections |
| POST | `/api/integrations/stripe` | Connect Stripe |
| POST | `/api/integrations/paypal` | Connect PayPal |
| POST | `/api/integrations/:id/test` | Test connection |
| DELETE | `/api/integrations/:id` | Disconnect |

## 12.7 Webhooks

Use provider-specific endpoints:

```text
POST /api/webhooks/stripe/:workspaceIntegrationId
POST /api/webhooks/paypal/:workspaceIntegrationId
POST /api/webhooks/flowforge/:webhookId
```

Provider webhook handlers must verify authenticity against the original request body or the provider's required verification procedure.

Webhook event deduplication and execution creation must be handled transactionally.

---

# 13. Real-Time Execution Monitoring

Use Server-Sent Events for the MVP.

SSE is sufficient because the frontend primarily receives execution status updates rather than sending continuous bidirectional messages.

Example event:

```json
{
  "type": "NODE_COMPLETED",
  "executionId": "execution-id",
  "nodeId": "verify_payment",
  "status": "SUCCEEDED",
  "timestamp": "2026-12-16T10:00:00.000Z"
}
```

Supported events:

- EXECUTION_STARTED
- NODE_STARTED
- NODE_COMPLETED
- NODE_FAILED
- NODE_SKIPPED
- EXECUTION_WAITING
- EXECUTION_COMPLETED
- EXECUTION_FAILED
- EXECUTION_CANCELLED

Persist events in PostgreSQL before publishing them.

The SSE endpoint must authenticate the user and verify workspace ownership. It must support reconnection using event IDs or a database-backed event cursor.

Redis Pub/Sub may be used for distributing live notifications between API and worker processes, but PostgreSQL remains the durable event history.

---

# 14. Security Requirements

Security is part of the core architecture, not a later enhancement.

### Authentication and authorization
- Authenticate every protected endpoint.
- Validate workspace membership.
- Enforce role-based permissions.
- Never trust workspace IDs supplied by the frontend without authorization checks.

### Integration security
- Encrypt provider credentials.
- Resolve credentials only in the backend.
- Mask sensitive values in logs.
- Verify all payment webhooks.
- Support credential rotation and revocation.

### Workflow execution security
- No arbitrary JavaScript execution.
- No unrestricted filesystem access.
- No direct database access from workflow nodes.
- Validate URLs and block private network access for HTTP nodes.
- Enforce request timeouts and payload limits.
- Apply node and workflow execution limits.

### AI security
- Treat prompts and generated JSON as untrusted input.
- Do not expose secrets in prompts.
- Do not let AI-generated node definitions expand the trusted node registry.
- Do not allow AI to bypass authorization or publishing.
- Require explicit user approval before publishing.

---

# 15. Testing Strategy

Use a layered testing strategy.

## 15.1 Unit tests

Test individual components in isolation.

### Workflow specification
- Valid workflow passes.
- Duplicate node IDs fail.
- Missing edge references fail.
- Unsupported nodes fail.
- Invalid node configuration fails.

### Graph engine
- Valid DAG passes.
- Cyclic graph fails.
- Disconnected node detection works.
- Conditional branches resolve correctly.
- Dependency resolution returns only ready nodes.

### Node registry
- Every registered node exposes a schema.
- Invalid configuration is rejected.
- Unknown node type cannot execute.
- Output schema is enforced.

### AI generator
- Valid structured output is accepted.
- Malformed output is rejected.
- Unsupported nodes are rejected.
- Correction attempts are bounded.
- Missing integration configuration is surfaced.

## 15.2 Integration tests

Use real PostgreSQL and Redis containers.

Test:

- Workflow creation and versioning.
- Publishing immutable versions.
- BullMQ enqueueing.
- Worker execution.
- Retry behavior.
- Worker crash recovery.
- Duplicate webhook events.
- Execution persistence.
- SSE event delivery.
- Credential resolution.

## 15.3 Payment integration tests

Use Stripe test mode and PayPal sandbox.

Test:

- Valid webhook.
- Invalid signature.
- Duplicate event.
- Successful payment verification.
- Failed payment verification.
- Provider timeout.
- Provider rate limiting.
- Reconciliation after an uncertain external operation.

Never use real payment credentials for automated tests.

## 15.4 End-to-end tests

Use Playwright.

Scenario:

1. Register a user.
2. Create a workspace.
3. Connect Stripe sandbox or PayPal sandbox.
4. Enter a natural-language prompt.
5. Generate workflow.
6. Inspect and edit nodes.
7. Validate the graph.
8. Publish.
9. Send a simulated webhook.
10. Observe live execution.
11. Verify execution logs and outputs.

## 15.5 Essential reliability tests

- Worker terminates after external operation succeeds but before database acknowledgement.
- Queue job is delivered more than once.
- Database transaction commits but Redis enqueueing fails.
- Two duplicate webhook events arrive simultaneously.
- User edits a workflow while an older version is executing.
- Credential is revoked during an execution.
- Execution reaches its timeout.
- A delayed node resumes after a worker restart.

These scenarios matter more than superficial test coverage.

---

# 16. Docker and Local Development

Use Docker Compose for local PostgreSQL and Redis.

The Next.js app, API and worker can run locally during development or as separate containers.

## 16.1 Compose configuration

`infrastructure/compose.yaml`

```yaml
services:
  postgres:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: flowforge
      POSTGRES_PASSWORD: flowforge_dev
      POSTGRES_DB: flowforge
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U flowforge"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: redis-server --appendonly yes
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 5s
      retries: 10

volumes:
  postgres_data:
  redis_data:
```

Pin verified image versions or digests before production deployment.

## 16.2 Environment configuration

`.env.example`

```env
NODE_ENV=development

DATABASE_URL=postgresql://flowforge:flowforge_dev@localhost:5432/flowforge

REDIS_URL=redis://localhost:6379

FIREWORKS_API_KEY=
FIREWORKS_MODEL=

STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=

PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_WEBHOOK_ID=
PAYPAL_ENVIRONMENT=sandbox

CREDENTIAL_ENCRYPTION_KEY=

APP_URL=http://localhost:3000
API_URL=http://localhost:4000
```

Never commit actual secrets.

Use a separate environment for each deployment target.

## 16.3 Development commands

Recommended root scripts:

```json
{
  "scripts": {
    "dev": "pnpm --parallel --filter './apps/*' dev",
    "build": "pnpm -r build",
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck",
    "test": "pnpm -r test",
    "db:generate": "pnpm --filter server prisma generate",
    "db:migrate": "pnpm --filter server prisma migrate dev",
    "db:deploy": "pnpm --filter server prisma migrate deploy"
  }
}
```

Use dedicated scripts to start the BullMQ worker and scheduler.

The worker must have an independent lifecycle and health check.

---

# 17. Phased Implementation Plan

Implementation must proceed in dependency order. Do not begin with UI polish or additional integrations before the workflow execution foundation is proven.

## Phase 1 — Repository and infrastructure foundation

Tasks:
- Initialize pnpm monorepo.
- Create Next.js application.
- Create Express TypeScript application.
- Configure shared packages.
- Configure PostgreSQL and Redis.
- Initialize Prisma.
- Implement authentication and workspaces.
- Configure Fireworks API access for product development.
- Connect the coding agent to Fireworks Nexus.

Deliverables:
- Running monorepo.
- Working local infrastructure.
- Database migrations.
- Authentication.
- Workspace creation.

Acceptance criteria:
A user can register, sign in and create a workspace.

## Phase 2 — Workflow specification and node registry

Tasks:
- Implement Zod workflow schema.
- Define node configuration schemas.
- Implement node registry.
- Implement graph validator.
- Implement cycle detection.
- Implement dependency resolution.
- Create sample workflow definitions.
- Write graph validation tests.

Deliverables:
- Versioned workflow contract.
- Node catalog.
- Graph validation engine.

Acceptance criteria:
A valid workflow can be parsed, validated and represented independently of the frontend.

## Phase 3 — AI workflow generation

Tasks:
- Implement Fireworks API client.
- Build intent analyzer.
- Build requirement extraction.
- Implement node catalog injection.
- Implement structured generation.
- Implement Zod validation.
- Implement graph validation feedback.
- Implement bounded correction attempts.
- Add workflow refinement.

Deliverables:
- Natural-language generation API.
- Validated workflow drafts.
- AI explanation and warnings.

Acceptance criteria:
A user can describe a business process and receive a valid workflow definition using only supported nodes.

## Phase 4 — Visual workflow editor

Tasks:
- Integrate React Flow.
- Create custom node components.
- Create trigger, action, condition and transform node styles.
- Implement node configuration forms.
- Implement edge connections.
- Add workflow validation feedback.
- Synchronize editor state with backend.
- Implement draft saving.

Deliverables:
- Interactive visual editor.
- Node configuration panel.
- Workflow generation preview.

Acceptance criteria:
A generated workflow can be visually edited, saved and retrieved without losing its graph structure.

## Phase 5 — Workflow execution engine

Tasks:
- Implement execution records.
- Implement transactional outbox.
- Configure BullMQ.
- Implement worker.
- Implement execution context.
- Implement node executor.
- Implement sequential DAG scheduling.
- Implement condition branch resolution.
- Persist node inputs and outputs.
- Implement retry policies.
- Implement timeout handling.
- Implement worker recovery.

Deliverables:
- Working asynchronous workflow engine.
- Persistent execution state.
- Node-level logs.

Acceptance criteria:
A published workflow executes reliably, records progress and can recover from eligible transient failures.

## Phase 6 — Stripe and PayPal integrations

Tasks:
- Implement provider adapter interfaces.
- Integrate Stripe SDK.
- Integrate PayPal API.
- Implement credential encryption.
- Implement Stripe webhook verification.
- Implement PayPal webhook verification.
- Normalize payment events.
- Implement webhook deduplication.
- Implement payment verification nodes.
- Implement sandbox test scenarios.

Deliverables:
- Stripe sandbox connection.
- PayPal sandbox connection.
- Verified payment triggers.
- Payment verification actions.

Acceptance criteria:
A test payment event can trigger a published workflow and safely proceed through its configured operations.

## Phase 7 — Real-time execution monitoring

Tasks:
- Implement execution event persistence.
- Implement SSE endpoint.
- Implement frontend event subscription.
- Build execution detail page.
- Display node-level status.
- Display sanitized inputs and outputs.
- Display failures and retry attempts.

Deliverables:
- Live execution dashboard.
- Execution history.
- Node-level observability.

Acceptance criteria:
Users can follow a workflow from trigger to completion and investigate individual node failures.

## Phase 8 — Stabilization and submission

Tasks:
- Run unit tests.
- Run database and queue integration tests.
- Run Stripe and PayPal sandbox tests.
- Run Playwright end-to-end tests.
- Test worker crash recovery.
- Audit secrets and authorization.
- Deploy web, API and worker separately.
- Prepare demo workflow.
- Record human-presented demonstration.
- Finalize README and architecture documentation.

Deliverables:
- Deployed application.
- Working end-to-end demo.
- Test report.
- Submission documentation.

Acceptance criteria:
A judge can independently experience natural-language workflow creation, visual editing, publishing, external triggering and execution monitoring.

---

# 18. MVP Scope and Prioritization

## Mandatory MVP

| Feature | Priority |
|---|---|
| Authentication and workspace | P0 |
| AI workflow generation | P0 |
| Structured workflow specification | P0 |
| Graph validation | P0 |
| React Flow editor | P0 |
| Workflow publishing | P0 |
| BullMQ execution | P0 |
| Webhook trigger | P0 |
| HTTP action | P0 |
| Conditional branching | P0 |
| Email action | P0 |
| Stripe integration | P0 |
| PayPal integration | P0 |
| Execution logs | P0 |
| Live execution status | P0 |

## Deferred features

- Multi-user collaborative editing.
- Arbitrary user-created code nodes.
- Marketplace of integrations.
- Advanced parallel execution.
- Complex nested workflows.
- AI autonomous workflow repair during production execution.
- Custom plugin marketplace.
- Billing and subscription management.

Do not allow deferred features to delay a working end-to-end product.

---

# 19. Primary Demonstration Scenario

## Customer Payment-to-Subscription Activation

This will be the flagship FlowForge demonstration.

User prompt:

"When a customer completes a Stripe or PayPal payment, verify the transaction, check whether the customer has an account, activate their subscription, send a payment receipt, and notify the administrator if payment verification fails."

Expected graph:

```text
Payment Webhook
       |
       v
Normalize Payment Event
       |
       v
Verify Payment
       |
       v
Payment Successful?
      / \
    Yes  No
     |    |
     v    v
Find   Notify Admin
Customer
     |
     v
Customer Exists?
    / \
  Yes  No
   |    |
   |    v
   |  Create Account
   |    |
   +----+
     |
     v
Activate Subscription
     |
     v
Send Receipt
     |
     v
Execution Complete
```

The demonstration must show:

1. Natural-language prompt.
2. AI-generated workflow.
3. Visual graph.
4. Node configuration.
5. Validation.
6. Publishing.
7. Stripe or PayPal sandbox webhook.
8. Real-time execution.
9. Successful branch.
10. Failed payment branch.
11. Execution logs.

The account lookup and subscription activation endpoints can initially be mocked with deterministic internal HTTP services. The payment event itself should use a real provider sandbox.

---

# 20. Definition of Done

FlowForge is considered ready for submission when all the following are satisfied.

### AI planning
- Natural-language instructions are understood.
- Only supported node types are generated.
- Generated definitions pass Zod validation.
- Invalid graphs are rejected or corrected.
- Users can review the generated workflow.

### Workflow editing
- Generated nodes render correctly.
- Nodes can be configured.
- Connections can be edited.
- Drafts can be saved.
- Published versions are immutable.

### Execution
- Published workflows can execute asynchronously.
- Every node has a persisted execution state.
- Conditional branches work correctly.
- Failures are classified.
- Transient failures can be retried safely.
- Duplicate events are deduplicated.
- Workers can recover from interruptions.

### Integrations
- Stripe sandbox events are verified.
- PayPal sandbox events are verified.
- Payment details are independently verified where required.
- Credentials are encrypted.
- Sensitive values are not exposed in logs.

### User experience
- Execution status updates in real time.
- Users can inspect execution history.
- Users can identify failed nodes.
- Users can view sanitized execution data.

### Submission
- Application is deployed.
- End-to-end demo works.
- README is complete.
- Architecture is documented.
- Human-presented demo video is ready.

---

# 21. Final Architectural Decision

FlowForge will use a modular monolith with independently deployed frontend, API, worker and scheduler processes.

Its core architecture will be built around three independent but connected layers:

**1. AI Planning Layer**

Interprets natural language, retrieves supported node definitions, generates structured workflow specifications and explains proposed automation.

**2. Workflow Definition Layer**

Validates specifications, enforces node contracts, checks graph integrity, manages drafts and publishes immutable versions.

**3. Deterministic Execution Layer**

Uses BullMQ to schedule work, executes trusted node implementations, persists results, handles retries and publishes execution events.

The AI layer must never have direct authority to execute arbitrary workflow code. All execution must pass through the validated workflow definition and trusted node registry.

**The product's defining capability is not simply generating automation with AI. It is reliably converting human intent into observable, controlled and repeatable business processes.**