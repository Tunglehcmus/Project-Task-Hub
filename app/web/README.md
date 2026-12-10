# Task Management Dashboard (web)

M2 dashboard — **React + Vite + TypeScript + Tailwind v4 + React Query** talking to the Worker API (`../api`). Simple-minimalism, 3-view philosophy (List + Kanban now; Calendar is M4). See PRD §10.

## Run

```bash
npm install
cp .env.example .env.local      # set VITE_API_BASE + VITE_API_TOKEN (matches the Worker's TASK_API_TOKEN)
npm run dev                     # http://localhost:5173  (needs the Worker running: cd ../api && npm run dev)
```

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest (quick-add parser)
npm run build       # tsc + vite build
```

## Architecture (gvn-react-arch)

```
src/
  lib/           api client, quick-add parser, color tokens, due-tone, cn()
  config/        query-key factory
  types/         TaskView + master types (mirror the API)
  services/      task / master / summary  (one place that builds API calls)
  hooks/         use-filters (URL searchParams = filter state) + queries/ (React Query)
  schemas/       Zod schemas for master-data forms
  components/ui/ CVA primitives (Button/Input/Select/Modal/Card/Field)
  components/task/ status chip/select, priority flag, due badge, label chips, assignee
  sections/      board (board-view + list-view + kanban-view), shell (sidebar/toolbar/quick-add),
                 cockpit (tiles), master (CRUD pages + settings)
  App.tsx        routes; main.tsx  entry (Router + React Query + Toaster)
```

## Features (PRD §10)

- **ListView** (`@tanstack/react-table`) — sortable columns, inline status change.
- **KanbanView** (`@dnd-kit`) — columns = status category, drag card → optimistic `PATCH`.
- **Quick-add** — `#project +person @label ^department pN` + NLP date (Vietnamese `mai`/`thứ 6`/… + chrono EN + `DD/MM`); live chips, click a chip to un-parse.
- **Cockpit tiles** — active / overdue / due-today / done / total → deep-link filters.
- **CRUD master data** — projects / people / departments / labels (RHF + Zod, delete guard with `force`).
- **Filters in the URL** (shareable), dark mode, semantic color tokens (status/priority/label).

## Notes / limitations

- **Token in bundle:** `VITE_API_TOKEN` is embedded in the client bundle (acceptable for the single-user/owner deployment per PRD §13; do not host this publicly with a privileged token). For multi-user later, move to a session/login flow.
- The dev server proxies nothing; CORS is allowed by the Worker for `CORS_ORIGIN` (default `http://localhost:5173`).
- No `favicon.ico` yet (harmless 404 in dev).
- Calendar view (schedule-x) and the agent config are later milestones (M4 / M3).
