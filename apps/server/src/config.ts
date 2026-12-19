import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().default("postgresql://flowforge:flowforge_dev@localhost:5432/flowforge"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_SECRET: z.string().default("dev-only-change-me-please"),
  CREDENTIAL_ENCRYPTION_KEY: z.string().default("dev-only-credential-encryption-key-32bytes"),
  FIREWORKS_API_KEY: z.string().optional().default(""),
  FIREWORKS_MODEL: z.string().optional().default("auto"),
  STRIPE_SECRET_KEY: z.string().optional().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(""),
  PAYPAL_CLIENT_ID: z.string().optional().default(""),
  PAYPAL_CLIENT_SECRET: z.string().optional().default(""),
  PAYPAL_WEBHOOK_ID: z.string().optional().default(""),
  PAYPAL_ENVIRONMENT: z.string().default("sandbox"),
  PAYPAL_API_BASE: z.string().optional().default(""),
  PAYPAL_WEBHOOK_DEV_BYPASS: z.string().optional().default("false"),
  SENDBYTE_API_URL: z.string().optional().default(""),
  SENDBYTE_API_KEY: z.string().optional().default(""),
  SENDBYTE_FROM_EMAIL: z.string().optional().default(""),
  RESEND_API_URL: z.string().optional().default("https://api.resend.com/emails"),
  RESEND_API_KEY: z.string().optional().default(""),
  RESEND_FROM_EMAIL: z.string().optional().default(""),
  GMAIL_SMTP_HOST: z.string().optional().default("smtp.gmail.com"),
  GMAIL_SMTP_PORT: z.coerce.number().int().default(465),
  GMAIL_USER: z.string().optional().default(""),
  GMAIL_APP_PASSWORD: z.string().optional().default(""),
  GMAIL_FROM_EMAIL: z.string().optional().default(""),
  APP_URL: z.string().default("http://localhost:3000"),
  API_URL: z.string().default("http://localhost:4000")
});

export const env = EnvSchema.parse(process.env);
