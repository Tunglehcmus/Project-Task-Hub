CREATE TABLE `workflow_run_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` integer NOT NULL,
	`level` text DEFAULT 'info' NOT NULL,
	`message` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `workflow_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "wf_events_level_ck" CHECK("workflow_run_events"."level" IN ('info','warn','error'))
);
--> statement-breakpoint
CREATE INDEX `ix_wf_events_run` ON `workflow_run_events` (`run_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `workflow_run_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` integer NOT NULL,
	`line_no` integer DEFAULT 0 NOT NULL,
	`raw_text` text NOT NULL,
	`idempotency_key` text,
	`action` text DEFAULT 'create' NOT NULL,
	`title` text NOT NULL,
	`parsed` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`task_id` integer,
	`task_human_id` text,
	`review_reason` text,
	`error` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `workflow_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "wf_items_action_ck" CHECK("workflow_run_items"."action" IN ('create','update','complete','cancel')),
	CONSTRAINT "wf_items_status_ck" CHECK("workflow_run_items"."status" IN ('pending','needs_review','succeeded','failed','cancelled'))
);
--> statement-breakpoint
CREATE INDEX `ix_wf_items_run` ON `workflow_run_items` (`run_id`);--> statement-breakpoint
CREATE TABLE `workflow_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text DEFAULT 'manual-intake' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`triggered_by` text,
	`started_at` text DEFAULT (datetime('now')) NOT NULL,
	`finished_at` text,
	`error` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	CONSTRAINT "wf_runs_status_ck" CHECK("workflow_runs"."status" IN ('pending','needs_review','succeeded','failed','cancelled'))
);
--> statement-breakpoint
CREATE INDEX `ix_wf_runs_created` ON `workflow_runs` (`created_at`);