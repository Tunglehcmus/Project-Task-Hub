import {
  cloudflareTest,
  readD1Migrations,
} from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

// Read drizzle-kit generated migrations (run `npm run db:generate` first) and
// hand them to the test Worker as a binding so each test starts on a fresh,
// migrated, isolated local D1.
const migrations = await readD1Migrations("./migrations");

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: migrations,
          TASK_API_TOKEN: "test-owner",
          TASK_AGENT_KEY: "test-agent",
          ENVIRONMENT: "test",
          STALE_DAYS: "5",
          CORS_ORIGIN:
            "https://project-task-hub.pages.dev,http://localhost:5173,http://127.0.0.1:5173",
          GAUTH_BASE_URL: "mock://primary",
          GAUTH_FALLBACK_BASE_URL: "mock://fallback",
          GAUTH_LOGIN_PATH: "/v1/admin/auth/login/username",
          GAUTH_ME_PATH: "/v1/me",
          GAUTH_TENANT_ID: "test-tenant",
          OWNER_GAUTH_PRINCIPAL_IDS: "nta7",
          // Prod allow-list (wrangler.jsonc) would reject the mock users.
          GAUTH_ALLOWED_USERS: "",
        },
      },
    }),
  ],
  test: {
    setupFiles: ["./test/apply-migrations.ts"],
  },
});
