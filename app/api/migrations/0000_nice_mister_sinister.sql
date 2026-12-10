CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text
);
--> statement-breakpoint
CREATE TABLE `checklist_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`text` text NOT NULL,
	`done` integer DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 1000 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `counters` (
	`key` text PRIMARY KEY NOT NULL,
	`value` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `departments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`color` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `labels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`color` text DEFAULT 'gray' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `labels_name_unique` ON `labels` (`name`);--> statement-breakpoint
CREATE TABLE `people` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`department_id` integer,
	`telegram_chat_id` text,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`human_id` text,
	`name` text NOT NULL,
	`description` text,
	`department_id` integer,
	`owner_id` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`color` text,
	`start_date` text,
	`due_date` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`owner_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "projects_status_ck" CHECK("projects"."status" IN ('active','on_hold','done','archived'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_human_id_unique` ON `projects` (`human_id`);--> statement-breakpoint
CREATE TABLE `task_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer,
	`event_type` text NOT NULL,
	`actor_type` text DEFAULT 'user' NOT NULL,
	`actor_id` text,
	`old_status` text,
	`new_status` text,
	`payload` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "events_actor_ck" CHECK("task_events"."actor_type" IN ('user','agent','cron'))
);
--> statement-breakpoint
CREATE INDEX `ix_events_task` ON `task_events` (`task_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `task_labels` (
	`task_id` integer NOT NULL,
	`label_id` integer NOT NULL,
	PRIMARY KEY(`task_id`, `label_id`),
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`label_id`) REFERENCES `labels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`human_id` text,
	`title` text NOT NULL,
	`description` text,
	`status_category` text DEFAULT 'not_started' NOT NULL,
	`status_label` text,
	`priority` text DEFAULT 'none' NOT NULL,
	`project_id` integer,
	`department_id` integer,
	`assignee_id` integer,
	`owner_raw` text,
	`parent_task_id` integer,
	`start_at` text,
	`due_at` text,
	`due_text` text,
	`next_reminder_at` text,
	`reminder_count` integer DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 1000 NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`source_ref` text,
	`idempotency_key` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`assignee_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`parent_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "tasks_status_ck" CHECK("tasks"."status_category" IN ('not_started','in_progress','done','cancelled')),
	CONSTRAINT "tasks_priority_ck" CHECK("tasks"."priority" IN ('none','low','medium','high','urgent')),
	CONSTRAINT "tasks_source_ck" CHECK("tasks"."source" IN ('manual','agent','cron','import')),
	CONSTRAINT "tasks_done_completed_ck" CHECK("tasks"."status_category" <> 'done' OR "tasks"."completed_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_human_id_unique` ON `tasks` (`human_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ux_tasks_idem` ON `tasks` (`idempotency_key`) WHERE "tasks"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_tasks_status` ON `tasks` (`status_category`);--> statement-breakpoint
CREATE INDEX `ix_tasks_due` ON `tasks` (`due_at`);--> statement-breakpoint
CREATE INDEX `ix_tasks_assignee` ON `tasks` (`assignee_id`);--> statement-breakpoint
CREATE INDEX `ix_tasks_project` ON `tasks` (`project_id`);--> statement-breakpoint
CREATE INDEX `ix_tasks_parent` ON `tasks` (`parent_task_id`);--> statement-breakpoint
CREATE INDEX `ix_tasks_reminder` ON `tasks` (`next_reminder_at`);