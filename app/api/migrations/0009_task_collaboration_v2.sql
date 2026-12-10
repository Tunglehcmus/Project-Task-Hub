ALTER TABLE `task_share_recipients` ADD `participation_state` text DEFAULT 'pending' NOT NULL CHECK (`participation_state` IN ('pending','accepted','declined'));
--> statement-breakpoint
ALTER TABLE `task_share_recipients` ADD `responded_at` text;
--> statement-breakpoint
ALTER TABLE `task_comments` ADD `kind` text DEFAULT 'comment' NOT NULL CHECK (`kind` IN ('comment','blocker'));
--> statement-breakpoint
ALTER TABLE `task_comments` ADD `resolved_at` text;
--> statement-breakpoint
ALTER TABLE `task_comments` ADD `resolved_by` text;
--> statement-breakpoint
CREATE TABLE `task_share_proposals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`share_recipient_id` integer NOT NULL,
	`field` text NOT NULL,
	`base_value` text,
	`proposed_value` text,
	`reason` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`idempotency_key` text,
	`decided_by` text,
	`decision_reason` text,
	`decided_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`share_recipient_id`) REFERENCES `task_share_recipients`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "share_proposals_field_ck" CHECK(`field` IN ('status_category','due_at')),
	CONSTRAINT "share_proposals_state_ck" CHECK(`state` IN ('pending','approved','rejected','withdrawn','superseded'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_task_share_proposals_idem` ON `task_share_proposals` (`share_recipient_id`,`idempotency_key`) WHERE `idempotency_key` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `ix_task_share_proposals_task_state` ON `task_share_proposals` (`task_id`,`state`,`created_at`);
--> statement-breakpoint
CREATE INDEX `ix_task_share_proposals_recipient_state` ON `task_share_proposals` (`share_recipient_id`,`state`,`created_at`);
--> statement-breakpoint
CREATE TABLE `collaboration_notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`principal_id` text NOT NULL,
	`type` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` integer,
	`task_id` integer,
	`message` text NOT NULL,
	`dedupe_key` text,
	`read_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_collaboration_notifications_dedupe` ON `collaboration_notifications` (`principal_id`,`dedupe_key`) WHERE `dedupe_key` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `ix_collaboration_notifications_inbox` ON `collaboration_notifications` (`principal_id`,`read_at`,`created_at`);
