# NexusAI

NexusAI turns a plain-language automation request into a workflow you can edit, publish and run. The AI only drafts. A deterministic engine executes, using node types registered in code.

This README is also the implementation guide for building the project with a coding agent on **Fireworks Nexus**. The full spec lives in `docs/blueprint.md`, where the product is still called FlowForge.

> **Status:** built. Phases 1–7 are implemented with unit tests and verified end-to-end execution; add sandbox credentials for live Stripe, PayPal and SendByte runs.

## Locked decisions

| Area | Choice |
|---|---|
| Monorepo | pnpm workspaces |
| Frontend | Next.js (App Router) + TypeScript |
| Backend | Express + TypeScript |
| Database | PostgreSQL + Prisma |
| Queue | BullMQ |
| Redis | Mandatory, run through Docker Compose |
| Payments | Stripe test mode and PayPal sandbox |
| AI for development | Fireworks Nexus |
| AI in the product | Fireworks inference |

Don't swap any of these without changing this table first.

## Two Fireworks paths

Keep them apart.

| | Coding agent | Product feature |
|---|---|---|
| Purpose | Writes and reviews the repo | Generates workflow drafts for users |
| Tool | Nexus CLI | Fireworks API, called from `apps/server` |
| Credential | Stored by `nexus login` | `FIREWORKS_API_KEY` in the server env |
| Runs in production | No | Yes |

Use a separate API key for each so you can revoke one without breaking the other.

## Set up the coding agent

You need Node.js 22+ and `bash`. On Windows, run the installer from Git Bash.

```bash
curl -fsSL https://nexus.fireworks.ai/install.sh | bash
nexus login
nexus claude          # or: nexus codex, nexus opencode, nexus cursor
nexus claude status
```

Start a new agent session after connecting. `nexus claude off` restores your old settings. If you still have FireConnect (the CLI's former name), run `fireconnect upgrade` once.

Connecting starts the harness on `auto`, which picks a model per turn. It can route to Anthropic or OpenAI models if you have access to them. To stay on Fireworks-hosted models, run `nexus auto --providers fireworks`, then connect again.

## Repository layout

```text
apps/
  web/                 Next.js, React Flow editor, execution monitor
  server/              Express API, worker, scheduler, Prisma
packages/
  contracts/           Zod schemas shared by web and server
  node-definitions/    Node catalog and config schemas
  shared/
  tsconfig/
infrastructure/        compose.yaml, scripts
docs/                  blueprint.md and design notes
```

The API, worker and scheduler are separate processes built from `apps/server`. Frontend code never runs workflow logic, and worker code never imports from `apps/web`.

## Local development

Requirements: Node.js 22+, pnpm, Docker with Compose, a Fireworks API key, Stripe and PayPal developer accounts.

```bash
pnpm install
cp .env.example apps/server/.env
docker compose -f infrastructure/compose.yaml up -d --wait
pnpm db:generate
pnpm db:migrate
pnpm dev                            # web :3000, API :4000
pnpm --filter server dev:worker     # second terminal
pnpm --filter server dev:scheduler  # third terminal
```

Put `NEXT_PUBLIC_API_URL=http://localhost:4000` in `apps/web/.env.local`. Nothing secret goes in a `NEXT_PUBLIC_` variable.

### Server environment

The Compose file must create a matching `nexusai` user and database.

```env
NODE_ENV=development
DATABASE_URL=postgresql://nexusai:nexusai_dev@localhost:5432/nexusai
REDIS_URL=redis://localhost:6379
FIREWORKS_API_KEY=
FIREWORKS_MODEL=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_WEBHOOK_ID=
PAYPAL_ENVIRONMENT=sandbox
SENDBYTE_API_URL=
SENDBYTE_API_KEY=
SENDBYTE_FROM_EMAIL=
RESEND_API_URL=https://api.resend.com/emails
RESEND_API_KEY=
RESEND_FROM_EMAIL=
GMAIL_USER=
GMAIL_APP_PASSWORD=
GMAIL_FROM_EMAIL=
# openssl rand -base64 32
CREDENTIAL_ENCRYPTION_KEY=
APP_URL=http://localhost:3000
API_URL=http://localhost:4000
```

The Stripe and PayPal values here are for local testing. At runtime, workflows use each workspace's encrypted credentials.

### Redis rules

- The server and worker must fail loudly if Redis is unreachable. No in-memory fallback.
- Set `--maxmemory-policy noeviction` in the Compose `redis` command, next to `--appendonly yes`.
- BullMQ worker connections need `maxRetriesPerRequest: null`.
- PostgreSQL holds the truth. Redis only moves work around.

### Payment webhooks locally

For Stripe, forward events with the Stripe CLI and use the signing secret it prints:

```bash
stripe listen --forward-to localhost:4000/api/webhooks/stripe/<integrationId>
```

PayPal needs a public HTTPS URL, so run a tunnel and register that address in the sandbox app. Mount webhook routes with a raw body parser before `express.json()`, or signature checks can fail.

## Rules for the coding agent

1. Read this file and `docs/blueprint.md` before editing. If they disagree, stop and ask.
2. Work on one phase at a time. Don't start the next until its exit check passes.
3. Run `pnpm typecheck`, `pnpm lint` and `pnpm test` before reporting a task done. Show the output.
4. Pin dependency versions and commit `pnpm-lock.yaml`. Stay on Prisma 6 unless you also migrate the datasource config for Prisma 7.
5. Never use `eval` or `new Function` for workflow expressions.
6. Never read, print or commit real secrets. Use sandbox keys only.
7. Money is an integer in minor units.
8. Don't mock away a failing test, and don't weaken validation to make one pass.
9. Scope every query to a workspace the user belongs to, and block private network addresses in HTTP nodes.

Prompt to start each phase:

```text
Read README.md and docs/blueprint.md. Implement Phase N only.
List the files you plan to change and any conflicts with the spec, then wait.
After approval, implement, run the checks and report what failed.
```

## Fix these gaps in the blueprint

- **Webhook deduplication:** `@@unique([provider, externalId])` lets one workspace's event block another's. Add an integration ID and make it unique with `externalId`.
- **Execution events:** the spec says to persist them before publishing, but the Prisma schema has no model for them.
- **Internal webhooks:** `/api/webhooks/flowforge/:webhookId` has no table mapping an ID to a workflow. Rename the path to `nexusai` while you're there.
- **Delay resumes:** reusing the execution ID as the job ID can get the continuation ignored. Use something like `<executionId>-<nodeId>-resume` (avoid `:` in custom job IDs).
- **Branch joins:** in the demo, "Activate Subscription" has two parents and one may be skipped. The scheduler must run it when at least one parent succeeded and the rest were skipped.
- **Still undecided:** session or JWT auth, and the email provider. Choose both before building them.

## Build plan

| Phase | Build | Exit check |
|---|---|---|
| 1. Foundation | Workspaces, apps, Compose, Prisma, auth, Nexus | A user registers, signs in and creates a workspace |
| 2. Contracts | Zod schemas, node registry, graph validator | Valid graphs pass; cycles and unknown nodes fail |
| 3. AI generation | Fireworks client, structured output, bounded correction | A prompt yields a valid draft using supported nodes only |
| 4. Editor | React Flow, node forms, draft saving | Edit, save and reload without losing structure |
| 5. Execution | Outbox, BullMQ, worker, retries, recovery | A published workflow survives a worker restart |
| 6. Payments | Stripe and PayPal adapters, webhooks | A redelivered sandbox payment still triggers exactly one execution |
| 7. Monitoring | Persisted events, SSE, execution pages | A user can trace a failure to its node |
| 8. Release | End-to-end tests, secrets audit, deploy, demo | The demo scenario runs from prompt to logs |

## Demo scenario

> When a customer completes a Stripe or PayPal payment, verify the transaction, check whether the customer has an account, activate their subscription, send a payment receipt, and notify the administrator if payment verification fails.

Show both the success and failure branches. Account lookup and activation can be mock HTTP services; the payment event should come from a real sandbox.

## Out of scope for the MVP

Collaborative editing, user-written code nodes, an integration or plugin marketplace, advanced parallel execution, nested workflows, autonomous repair in production, and subscription billing for NexusAI itself.