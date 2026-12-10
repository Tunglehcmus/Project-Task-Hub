#!/usr/bin/env node
/**
 * Guard for commands that write to LIVE production on the owner's Cloudflare
 * account (pcuranus@gmail.com): Worker `project-task-hub` + D1 `project-task-hub`.
 * Covers deploy, db:migrate:remote and db:seed:remote.
 *
 * Production is deployed from branch `talent`. Other branches — `main` above
 * all — do not contain this code (task sharing, migrations 0008/0009, the
 * ASSETS binding), so deploying from them silently overwrites production.
 * That already happened once (Cloudflare deployment 2026-07-21: "Restore
 * Talent sharing V2 source 8825500 after accidental overwrite").
 */
import { execSync } from "node:child_process";

const PROD_BRANCH = "talent";

if (process.env.ALLOW_PROD_FROM_ANY_BRANCH === "1") process.exit(0);

const branch = execSync("git rev-parse --abbrev-ref HEAD", {
  encoding: "utf8",
}).trim();

if (branch === PROD_BRANCH) process.exit(0);

console.error(`
✘ CHẶN — lệnh này ghi vào production, nhưng branch hiện tại là "${branch}".

  Production (Worker + D1 \`project-task-hub\`, account pcuranus@gmail.com) deploy
  từ branch \`${PROD_BRANCH}\`. Branch "${branch}" thiếu code đang chạy thật
  (task sharing, migration 0008/0009, binding ASSETS) → chạy tiếp sẽ ĐÈ MẤT
  production.

  Đúng cách:  git checkout ${PROD_BRANCH} && npm run <lệnh>
  Ép chạy:    ALLOW_PROD_FROM_ANY_BRANCH=1 npm run <lệnh>
`);
process.exit(1);
