-- Sample seed data (PRD §12 M1 "seed mẫu"). Idempotent on fixed ids.
-- Apply AFTER migrations:  npm run db:migrate:local && npm run db:seed:local

INSERT OR IGNORE INTO departments (id, name, color) VALUES
  (1, 'Tech', 'blue'),
  (2, 'Operations', 'green'),
  (3, 'Marketing', 'purple');

INSERT OR IGNORE INTO people (id, name, department_id) VALUES
  (1, 'NTA7', 1),
  (2, 'Việt', 1),
  (3, 'Nam', 2);

INSERT OR IGNORE INTO projects (id, human_id, name, description, department_id, owner_id, status, color) VALUES
  (1, 'PRJ-2026-001', 'Alpha', 'Dự án mẫu', 1, 1, 'active', 'indigo');

INSERT OR IGNORE INTO labels (id, name, color) VALUES
  (1, 'báo-cáo', 'blue'),
  (2, 'design', 'purple'),
  (3, 'gấp', 'red'),
  (4, 'Revenue', 'green'),
  (5, 'Profit', 'blue'),
  (6, 'Operations', 'gray');

-- active tasks
INSERT OR IGNORE INTO tasks
  (id, human_id, title, status_category, priority, project_id, department_id, assignee_id, due_at, source) VALUES
  (1, 'TASK-2026-0001', 'Làm slide pitch cho dự án Alpha', 'in_progress', 'high',   1, 1, 1, '2026-06-20T09:00:00Z', 'manual'),
  (2, 'TASK-2026-0002', 'Viết nội dung báo cáo tháng',      'not_started', 'medium', 1, 1, 2, '2026-06-15T17:00:00Z', 'manual'),
  (3, 'TASK-2026-0003', 'Review thiết kế banner',           'not_started', 'low',    NULL, 3, 3, NULL, 'manual');

-- a completed task (CHECK requires completed_at when done)
INSERT OR IGNORE INTO tasks
  (id, human_id, title, status_category, priority, project_id, assignee_id, completed_at, source) VALUES
  (4, 'TASK-2026-0004', 'Họp kickoff Alpha', 'done', 'none', 1, 1, '2026-06-10T10:00:00Z', 'manual');

INSERT OR IGNORE INTO task_labels (task_id, label_id) VALUES (1, 2), (1, 3), (2, 1);

INSERT OR IGNORE INTO checklist_items (id, task_id, text, done, sort_order) VALUES
  (1, 1, 'Dựng outline',   1, 10),
  (2, 1, 'Viết nội dung',  0, 20),
  (3, 1, 'Review',         0, 30);

-- keep app-generated human-ids monotonic after the seed
INSERT INTO counters (key, value) VALUES ('task:2026', 4)
  ON CONFLICT(key) DO UPDATE SET value = max(counters.value, 4);
INSERT INTO counters (key, value) VALUES ('prj:2026', 1)
  ON CONFLICT(key) DO UPDATE SET value = max(counters.value, 1);
