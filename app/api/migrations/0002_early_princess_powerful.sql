PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_people` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'internal' NOT NULL,
	`department_id` integer,
	`telegram_chat_id` text,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "people_kind_ck" CHECK("__new_people"."kind" IN ('internal','partner','role'))
);
--> statement-breakpoint
INSERT INTO `__new_people`("id", "name", "kind", "department_id", "telegram_chat_id", "is_active", "created_at") SELECT "id", "name", 'internal', "department_id", "telegram_chat_id", "is_active", "created_at" FROM `people`;--> statement-breakpoint
DROP TABLE `people`;--> statement-breakpoint
ALTER TABLE `__new_people` RENAME TO `people`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `ux_people_name` ON `people` (`name`);