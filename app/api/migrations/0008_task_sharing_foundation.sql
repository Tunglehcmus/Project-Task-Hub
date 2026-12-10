ALTER TABLE `people` ADD `principal_id` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_people_principal` ON `people` (`principal_id`) WHERE `principal_id` IS NOT NULL;
--> statement-breakpoint
ALTER TABLE `task_comments` ADD `visibility` text NOT NULL DEFAULT 'owner' CHECK (`visibility` IN ('owner','shared'));
--> statement-breakpoint
CREATE INDEX `ix_comments_task_visibility` ON `task_comments` (`task_id`,`visibility`,`created_at`);
--> statement-breakpoint
CREATE TABLE `task_share_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`root_task_id` integer NOT NULL,
	`scope` text DEFAULT 'subtree' NOT NULL,
	`state` text DEFAULT 'active' NOT NULL,
	`created_by_principal` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`root_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `share_rules_scope_ck` CHECK (`scope` IN ('task','subtree')),
	CONSTRAINT `share_rules_state_ck` CHECK (`state` IN ('active','revoked')),
	CONSTRAINT `ux_task_share_rules_root` UNIQUE(`root_task_id`)
);
--> statement-breakpoint
CREATE INDEX `ix_task_share_rules_root_state` ON `task_share_rules` (`root_task_id`,`state`);
--> statement-breakpoint
CREATE TABLE `task_share_recipients` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`share_rule_id` integer NOT NULL,
	`person_id` integer NOT NULL,
	`permission` text DEFAULT 'viewer' NOT NULL,
	`added_by_principal` text NOT NULL,
	`added_at` text DEFAULT (datetime('now')) NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`share_rule_id`) REFERENCES `task_share_rules`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `share_recipients_permission_ck` CHECK (`permission` IN ('viewer','commenter')),
	CONSTRAINT `ux_task_share_recipients_rule_person` UNIQUE(`share_rule_id`,`person_id`)
);
--> statement-breakpoint
CREATE INDEX `ix_task_share_recipients_person_active` ON `task_share_recipients` (`person_id`,`revoked_at`,`share_rule_id`);
--> statement-breakpoint
CREATE TABLE `task_share_receipts` (
	`share_recipient_id` integer PRIMARY KEY NOT NULL,
	`last_viewed_at` text,
	`acknowledged_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`share_recipient_id`) REFERENCES `task_share_recipients`(`id`) ON UPDATE no action ON DELETE cascade
);
