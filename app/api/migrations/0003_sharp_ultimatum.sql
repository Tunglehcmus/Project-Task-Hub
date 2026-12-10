CREATE TABLE `task_comments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`body` text NOT NULL,
	`author_type` text DEFAULT 'user' NOT NULL,
	`author_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "comments_author_ck" CHECK("task_comments"."author_type" IN ('user','agent','cron'))
);
--> statement-breakpoint
CREATE INDEX `ix_comments_task` ON `task_comments` (`task_id`,`created_at`);