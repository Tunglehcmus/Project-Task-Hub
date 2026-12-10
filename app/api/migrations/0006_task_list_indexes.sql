CREATE INDEX IF NOT EXISTS `ix_tasks_sort_created` ON `tasks` (`sort_order`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ix_checklist_task` ON `checklist_items` (`task_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ix_checklist_task_done` ON `checklist_items` (`task_id`,`done`);
