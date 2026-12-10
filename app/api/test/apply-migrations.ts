import { applyD1Migrations, env } from "cloudflare:test";

// Runs once before the test file; with isolated storage each test then starts
// from this migrated state.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
