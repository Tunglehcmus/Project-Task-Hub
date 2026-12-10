---
name: talent-task-cowork-qc
description: Audit, implement, or release the authenticated Talent Task co-work sharing flow at talent-task.pages.dev. Use for changes to task sharing, recipient permissions, collaboration lifecycle, claims, shared comments/blockers, proposals, owner decisions, notifications, responsive shared pages, or any request to QC the sharing workflow end to end.
---

# Talent Task Co-work QC

Use the repo source and local/test runtime as truth. Treat `talent-task.pages.dev` as the only Talent Task production host; never substitute `nta7.net`.

## Contract to preserve

- Keep authorization (`viewer|commenter`) separate from participation (`pending|accepted|declined`). Display `commenter` as **Cộng tác**.
- Let Viewer read and acknowledge only.
- Let an accepted Collaborator claim only an unassigned accessible subtask, update only work assigned to their mapped person, and toggle only that work's checklist.
- Preserve the completion guard. Never expose or pass `force=true` from shared routes.
- Route root status, reopen, cancel and deadline changes through proposals. Apply a proposal only when its current value still equals `baseValue`.
- Keep `owner` comments private and `shared` comments visible to recipients. Never backfill old owner notes into the shared thread.
- Return 404 for missing/revoked/non-recipient access. Do not leak private task fields or raw audit payloads.
- On revoke, remove access immediately and supersede pending proposals.

## Required workflow

1. Read `AGENTS.md`, `.agent/PROJECT_STATE.md`, `.agent/DECISIONS.md`, `docs/UI_DESIGN_STANDARD.md`, and `docs/TASK_SHARING_IMPLEMENTATION_PLAN.md`.
2. Run GitNexus context/query and upstream impact for every existing symbol to edit. Stop and warn on HIGH/CRITICAL.
3. Add schema/migration, service and route changes before UI. Keep server-returned capability flags as the UI source of truth.
4. Keep Owner inside the standard workspace sidebar. Keep Member inside `SharedLayout`.
5. Put task identity first and the action center before long subtask content on mobile; use a sticky action rail at `lg+`.
6. Preserve drafts on tab/layout changes, use 16px mobile inputs, and keep touch targets at least 44px.
7. Add API contract tests and real `SharedTaskPage` component tests. A mocked route shell is not page QC.
8. Run the full gates below. Fix failures, rerun the affected family, then rerun the full gate.
9. Run GitNexus `detect_changes({scope:"compare", base_ref:"main"})`, update project memory/logs, and commit only after all gates pass.

For repeatable mocked browser layout and interaction QC, run `scripts/browser-qc.cjs` from this skill with `QC_BASE_URL` pointing at the local production preview and a Node runtime where `playwright` is resolvable.

## Mandatory QC matrix

- Role × participation × action: Viewer; Collaborator pending/accepted/declined; Owner decision.
- Scope: direct task, inherited subtree, task-only exclusion, revoked and non-recipient.
- Work: claim race, already assigned, root claim denied, own/not-own status, checklist, completion guard.
- Proposal: idempotent replay, approve, reject, withdraw, double decision, stale base conflict, revoke supersede.
- Privacy: owner notes absent from recipient DTO; shared thread visible both ways; names preferred over principal IDs.
- Notifications: collaborator action reaches owner; owner reply/decision/blocker resolution reaches recipient; read acknowledgement works.
- Responsive browser: 320, 375, 390, 768, 1024, 1366, 1440, 1920; light/dark; keyboard/focus; no horizontal overflow; no action hidden below a long tree.
- Build hygiene: API/Web typecheck and full tests, production Web build with `VITE_API_BASE=https://talent-task.pages.dev`, Pages Functions compile, both npm audits, migration apply plus `foreign_key_check`, forbidden-host scan.

## Release boundary

Do not migrate remote D1, deploy Worker/Pages, create live shares, push, or mutate production without explicit authorization. If authorized, verify the exact role + route + hostname after deploy; a local mock or adjacent host is not production proof.

## Lessons

Do: test the exact page and role, keep safe direct work separate from proposals, use atomic conditional writes, and record evidence.

Avoid: calling acknowledgement “collaboration”, placing the composer after a long tree, inferring permissions in the client, exposing `force=true`, claiming UI PASS from route-shell mocks, or treating a successful build as deployed proof.
