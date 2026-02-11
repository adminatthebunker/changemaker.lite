import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  // Server
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  API_URL: z.string().default('http://localhost:4000'),
  ADMIN_URL: z.string().default('http://localhost:3000'),
  DOMAIN: z.string().default('cmlite.org'),

  // Database
  DATABASE_URL: z.string(),

  // Redis
  REDIS_URL: z.string().default('redis://redis-changemaker:6379'),

  // JWT
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_EXPIRY: z.string().default('7d'),

  // Encryption (for DB-stored secrets like SMTP password; falls back to JWT_ACCESS_SECRET)
  ENCRYPTION_KEY: z.string().optional(),

  // SMTP
  SMTP_HOST: z.string().default('mailhog-changemaker'),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().default('noreply@cmlite.org'),
  SMTP_FROM_NAME: z.string().default('Changemaker Lite'),
  EMAIL_TEST_MODE: z.string().default('true'),
  TEST_EMAIL_RECIPIENT: z.string().default('admin@cmlite.org'),

  // Listmonk
  LISTMONK_URL: z.string().default('http://listmonk-app:9000'),
  LISTMONK_ADMIN_USER: z.string().default('admin'),
  LISTMONK_ADMIN_PASSWORD: z.string().default(''),
  LISTMONK_SYNC_ENABLED: z.string().default('false'),
  LISTMONK_PROXY_PORT: z.coerce.number().default(9002),

  // Represent API (Canadian electoral data)
  REPRESENT_API_URL: z.string().default('https://represent.opennorth.ca'),

  // CORS
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().default(500),

  // Geocoding
  MAPBOX_API_KEY: z.string().optional(),
  GEOCODING_RATE_LIMIT_MS: z.coerce.number().default(1100),

  // Platform Services (NocoDB, n8n, Gitea)
  NOCODB_URL: z.string().default('http://changemaker-v2-nocodb:8080'),
  NOCODB_PORT: z.coerce.number().default(8091),
  NOCODB_EMBED_PORT: z.coerce.number().default(8881),
  N8N_URL: z.string().default('http://n8n-changemaker:5678'),
  N8N_PORT: z.coerce.number().default(5678),
  N8N_EMBED_PORT: z.coerce.number().default(8882),
  GITEA_URL: z.string().default('http://gitea-changemaker:3000'),
  GITEA_PORT: z.coerce.number().default(3030),
  GITEA_EMBED_PORT: z.coerce.number().default(8883),

  // MailHog (email testing UI)
  MAILHOG_URL: z.string().default('http://mailhog-changemaker:8025'),
  MAILHOG_EMBED_PORT: z.coerce.number().default(8884),

  // Pangolin (tunnel / reverse proxy)
  PANGOLIN_API_URL: z.string().default(''),
  PANGOLIN_API_KEY: z.string().default(''),
  PANGOLIN_ORG_ID: z.string().default(''),
  PANGOLIN_SITE_ID: z.string().default(''),
  PANGOLIN_ENDPOINT: z.string().default(''),
  PANGOLIN_NEWT_ID: z.string().default(''),
  PANGOLIN_NEWT_SECRET: z.string().default(''),

  // NAR (National Address Register)
  NAR_DATA_DIR: z.string().default('/data'),

  // Docs / Code Server
  CODE_SERVER_URL: z.string().default('http://code-server-changemaker:8080'),
  CODE_SERVER_PORT: z.coerce.number().default(8888),
  MKDOCS_PREVIEW_URL: z.string().default('http://mkdocs-changemaker:8000'),
  MKDOCS_PORT: z.coerce.number().default(4003),
  MKDOCS_DOCS_PATH: z.string().default('/mkdocs/docs'),
  MKDOCS_CONFIG_PATH: z.string().default('/mkdocs/mkdocs.yml'),
  MKDOCS_CONTAINER_NAME: z.string().default('mkdocs-changemaker'),
  MKDOCS_SITE_SERVER_URL: z.string().default('http://mkdocs-site-server-changemaker:80'),
  MKDOCS_SITE_SERVER_PORT: z.coerce.number().default(4004),
});

export type Env = z.infer<typeof envSchema>;

function validateEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('Invalid environment variables:');
    console.error(result.error.flatten().fieldErrors);
    process.exit(1);
  }
  return result.data;
}

export const env = validateEnv();
