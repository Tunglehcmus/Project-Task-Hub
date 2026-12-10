CREATE INDEX IF NOT EXISTS `ix_tasks_sort_created_desc` ON `tasks` (`sort_order` ASC, `created_at` DESC);
