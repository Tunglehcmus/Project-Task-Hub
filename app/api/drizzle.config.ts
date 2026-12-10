import { defineConfig } from "drizzle-kit";

// Migration SQL is generated offline from the schema (no DB connection needed):
//   npm run db:generate   ->  writes ./migrations/*.sql
// then applied to D1 with wrangler:
//   npm run db:migrate:local   /   npm run db:migrate:remote
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./migrations",
});
