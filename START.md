# Starting FlowForge

This guide runs the full local stack: PostgreSQL, Redis, the Express API, the BullMQ worker, the scheduler and the Next.js web app.

## Prerequisites

- Node.js 22+
- pnpm 10+
- Docker with Docker Compose
- Ports `3000`, `4000`, `5432` and `6379` available
- Optional for AI drafting: a Fireworks API key
- Optional for live sandbox payments/email: Stripe, PayPal and SendByte credentials

## 1. Install dependencies

From the `FlowForge` folder:

```bash
pnpm install
```

## 2. Create the server environment file

```bash
cp .env.example apps/server/.env
```

Edit `apps/server/.env`.

Generate two independent secrets:

```bash
openssl rand -base64 32   # JWT_SECRET
openssl rand -base64 32   # CREDENTIAL_ENCRYPTION_KEY
```

At minimum, set:

```env
NODE_ENV=development
DATABASE_URL=postgresql://flowforge:flowforge_dev@localhost:5432/flowforge
REDIS_URL=redis://localhost:6379
JWT_SECRET=<generated value>
CREDENTIAL_ENCRYPTION_KEY=<generated value>
APP_URL=http://localhost:3000
API_URL=http://localhost:4000
```

To enable AI workflow drafting, also set:

```env
FIREWORKS_API_KEY=<your Fireworks key>
FIREWORKS_MODEL=auto
```

> On a Fireworks Nexus plan, use `auto` or `nexus` for `FIREWORKS_MODEL`. Account-specific direct model IDs can return 404/403 if they are not included in your plan.

To use Resend for email delivery without a verified SendByte domain, set:

```env
RESEND_API_URL=https://api.resend.com/emails
RESEND_API_KEY=<your Resend API key>
RESEND_FROM_EMAIL=onboarding@resend.dev
```

`onboarding@resend.dev` works for Resend testing to your own account email. Use a verified domain for production. You can also connect Resend from the Integrations page and store its key there instead of the environment.

To send through **Gmail SMTP**, enable 2-Step Verification on the Google account, create an App Password, and set:

```env
GMAIL_SMTP_HOST=smtp.gmail.com
GMAIL_SMTP_PORT=465
GMAIL_USER=yourname@gmail.com
GMAIL_APP_PASSWORD=<16-character Google App Password>
GMAIL_FROM_EMAIL=yourname@gmail.com
```

You can also add Gmail SMTP from the Integrations page: choose **Email** → **Gmail SMTP**, enter the Gmail address and App Password. Never use your normal Google account password.

> The API and worker read the same `apps/server/.env`. Keep `CREDENTIAL_ENCRYPTION_KEY` identical anywhere both processes run, otherwise the worker cannot decrypt workspace credentials.

## 3. Start PostgreSQL and Redis

```bash
docker compose -f infrastructure/compose.yaml up -d --wait
```

Confirm both containers are healthy:

```bash
docker compose -f infrastructure/compose.yaml ps
```

## 4. Generate Prisma client and apply migrations

```bash
pnpm db:generate
pnpm db:migrate
```

For a managed/deployment database (Render, Neon, Supabase, etc.), use `pnpm db:deploy` instead of `pnpm db:migrate`.

`prisma migrate dev` is for local development databases only — it creates a shadow database and may try to terminate existing connections, which managed PostgreSQL roles often cannot do (for example: `permission denied to terminate process`). If your `apps/server/.env` points at Render, run:

```bash
pnpm --filter server db:deploy
```

To develop migrations locally, point `DATABASE_URL` at a local PostgreSQL/Docker instance and keep the Render URL only for deployment.

## 5. Configure the web rewrite (optional locally)

The web app proxies `/api/*` to `API_URL`, which defaults to `http://localhost:4000`. To override it, create `apps/web/.env.local`:

```env
API_URL=http://localhost:4000
```

Do not put secrets in `NEXT_PUBLIC_*` variables.

## 6. Start the processes

Use separate terminals from the `FlowForge` folder.

Terminal 1 — API:

```bash
pnpm dev:api
```

Terminal 2 — worker:

```bash
pnpm dev:worker
```

Terminal 3 — scheduler:

```bash
pnpm dev:scheduler
```

Terminal 4 — web:

```bash
pnpm dev:web
```

`pnpm dev` starts only the web app and API. The worker and scheduler must still be started separately.

## 7. Verify the stack

API health check:

```bash
curl http://localhost:4000/healthz
```

Expected:

```json
{"success":true,"data":{"status":"ok"}}
```

Open the app:

```text
http://localhost:3000
```

## 8. First run in the UI

1. Register a new account on `/login`.
2. Open **Workspaces** and create a workspace, then select it.
3. Open **Integrations** and connect the services you want to use (Stripe, PayPal, Resend/SendByte/Gmail Email, generic HTTP/inventory API, Google Calendar or Stripe Issuing).
4. Open **Workflows** and paste the demo prompt or write your own, then click **Generate workflow draft**.
5. Click **Save draft & open editor**.
6. In the editor, review nodes, edit configuration, then click **Validate**, **Save draft** and **Publish**.
7. Click **Test run** to execute the draft with sample data, or trigger a published workflow through its webhook.
8. Open **Executions** to watch persisted node states and logs stream live.

> AI generation requires `FIREWORKS_API_KEY`. Without it, manual workflow creation and execution still work.

## 9. Payment webhooks locally

### Stripe

Forward Stripe test events to the workspace integration:

```bash
stripe listen --forward-to localhost:4000/api/webhooks/stripe/<integrationId>
```

Use the signing secret printed by the Stripe CLI as the integration's webhook secret (or set `STRIPE_WEBHOOK_SECRET` in `apps/server/.env`).

### PayPal

Real PayPal sandbox webhooks require a public HTTPS URL. Run a tunnel (for example ngrok or Cloudflare Tunnel) and register:

```text
https://<tunnel-host>/api/webhooks/paypal/<integrationId>
```

in the PayPal sandbox app.

For local development without a tunnel, enable the dev-only bypass in `apps/server/.env`:

```env
NODE_ENV=development
PAYPAL_WEBHOOK_DEV_BYPASS=true
```

Then POST a PayPal-shaped event directly (use your workspace PayPal integration id):

```bash
curl -X POST http://localhost:4000/api/webhooks/paypal/<integrationId> \
  -H "Content-Type: application/json" \
  -d '{
    "id": "WH-DEV-1",
    "event_type": "PAYMENT.CAPTURE.COMPLETED",
    "resource": {
      "id": "CAPTURE-1",
      "supplementary_data": { "related_ids": { "order_id": "ORDER-123" } },
      "amount": { "value": "49.99", "currency_code": "USD" },
      "payer": { "email_address": "customer@example.com" }
    }
  }'
```

The bypass is ignored when `NODE_ENV=production`. For real PayPal verification, set `PAYPAL_WEBHOOK_ID` to the `WH-...` webhook id from the PayPal developer dashboard (not a URL) and remove the bypass.

### Internal webhooks

Published workflows with a webhook trigger expose:

```text
POST /api/webhooks/nexusai/<webhookId>
```

The webhook id is shown in the editor after publishing. Send the `provider` field in the payload so provider-routing conditions evaluate correctly:

```bash
curl -X POST http://localhost:4000/api/webhooks/nexusai/<webhookId> \
  -H "Content-Type: application/json" \
  -d '{
    "provider": "stripe",
    "amount": 4999,
    "currency": "USD",
    "paymentReference": "pi_demo_123",
    "customerReference": "customer@example.com",
    "customerEmail": "customer@example.com",
    "customerName": "Demo Customer"
  }'
```

If a payment, email or HTTP action node omits `integrationId`, FlowForge uses the workspace's first active integration for that provider.


## Google Calendar, Inventory and Stripe Issuing

Connect these from **Integrations**:

- **Google Calendar:** Google OAuth client ID, client secret and refresh token with Calendar access. Optional default calendar ID.
- **HTTP service / inventory API:** Base URL and optional Authorization header. Use the **Inventory API** node (or HTTP node) with resource paths such as `/inventory`, `/receipts`, `/financial-statements` and `/walk-ins`.
- **Stripe Issuing:** Stripe secret key plus optional cardholder ID and issued card ID. Purchases are approval-gated: when the workflow reaches an `action.purchase` node, the execution becomes `WAITING` and a pending approval appears in **Executions**. Approving resumes the run; rejecting fails it. Test-mode keys simulate an Issuing authorization; live mode requires the issued card at merchant checkout.

Company email uses the existing Email integration selected as the workspace default (Gmail SMTP, Resend or SendByte).


## Deploying web and server separately on Vercel

When the web and server are separate Vercel projects, configure each project with the correct Root Directory.

### Web project (Root Directory: `apps/web`)

Add these Project Environment Variables in Vercel, then redeploy:

```env
API_URL=https://<your-server-deployment-url>
```

- Use the server origin only, without a trailing `/api`.
- `NEXT_PUBLIC_API_URL` is accepted as a fallback name.
- The Next.js app rewrites browser `/api/*` requests to `${API_URL}/api/*`, keeping cookies same-origin in the browser.
- Environment changes require a new deployment because Next rewrites are evaluated at build time.

### Server project (Root Directory: `apps/server`)

Add the server environment variables (`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, AI/payment/email keys, etc.) and set:

```env
APP_URL=https://<your-web-deployment-url>
API_URL=https://<your-server-deployment-url>
```

- If you need multiple allowed web origins, `APP_URL` accepts a comma-separated list.
- `apps/server/vercel.json` and `apps/server/api/index.ts` expose the Express app as a serverless function for Vercel.
- Apply migrations to the production database with `pnpm --filter server db:deploy`.

### Important worker/scheduler note

The API can run serverless, but BullMQ workers, delay continuations, the outbox dispatcher and the scheduler require a long-running process. Deploy the `worker` and `scheduler` processes on Render/Railway/Fly (see `render.yaml`). If you keep the API on Render instead, point the Vercel web project `API_URL` at the Render API URL.

## 10. Stop everything

Stop the four terminal processes with `Ctrl+C`, then stop the containers:

```bash
docker compose -f infrastructure/compose.yaml down
```

## Troubleshooting

- **Redis or PostgreSQL connection error:** confirm Docker is running and the `infrastructure/compose.yaml` containers are healthy. The server and worker intentionally fail loudly; there is no in-memory fallback.
- **`Environment variable not found: DATABASE_URL`:** `apps/server/.env` is missing or the command was run outside `apps/server`.
- **Prisma client errors after schema changes:** run `pnpm db:generate`.
- **AI generation returns 503:** `FIREWORKS_API_KEY` is not configured in `apps/server/.env`.
- **Web calls return 404/connection refused:** confirm the API is on port `4000` and `API_URL` matches.
- **Worker does not pick up executions:** confirm `pnpm dev:worker` and `pnpm dev:scheduler` are running and connected to the same Redis database.
