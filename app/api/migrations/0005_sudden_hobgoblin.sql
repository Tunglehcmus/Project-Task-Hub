ALTER TABLE `projects` ADD `short_name` text;--> statement-breakpoint
UPDATE `projects`
SET `short_name` = CASE `human_id`
	WHEN 'PRJ-2026-001' THEN 'Bảo mật KH'
	WHEN 'PRJ-2026-002' THEN 'Local AI'
	WHEN 'PRJ-2026-003' THEN '2ND BU'
	WHEN 'PRJ-2026-004' THEN 'Task Mgmt'
	WHEN 'PRJ-2026-005' THEN 'Digital Perf'
	WHEN 'PRJ-2026-007' THEN 'Web-V2'
	WHEN 'PRJ-2026-008' THEN 'Promotion'
	WHEN 'PRJ-2026-010' THEN 'Ops Mgmt'
	WHEN 'PRJ-2026-020' THEN 'Chế tài'
	WHEN 'PRJ-2026-021' THEN 'Vốn lưu động'
	WHEN 'PRJ-2026-022' THEN 'Personal'
	WHEN 'PRJ-2026-023' THEN 'Product Specs'
	WHEN 'PRJ-2026-024' THEN 'Media Hub'
	WHEN 'PRJ-2026-027' THEN 'Supplier Inv'
	WHEN 'PRJ-2026-028' THEN 'CDP'
	WHEN 'PRJ-2026-029' THEN 'Agent Workflow'
	ELSE `name`
END
WHERE `short_name` IS NULL OR trim(`short_name`) = '';--> statement-breakpoint
UPDATE `projects`
SET `color` = CASE `human_id`
	WHEN 'PRJ-2026-001' THEN 'pink'
	WHEN 'PRJ-2026-002' THEN 'orange'
	WHEN 'PRJ-2026-003' THEN 'purple'
	WHEN 'PRJ-2026-004' THEN 'blue'
	WHEN 'PRJ-2026-005' THEN 'indigo'
	WHEN 'PRJ-2026-007' THEN 'yellow'
	WHEN 'PRJ-2026-008' THEN 'green'
	WHEN 'PRJ-2026-010' THEN 'red'
	WHEN 'PRJ-2026-020' THEN 'orange'
	WHEN 'PRJ-2026-021' THEN 'brown'
	WHEN 'PRJ-2026-022' THEN 'gray'
	WHEN 'PRJ-2026-023' THEN 'purple'
	WHEN 'PRJ-2026-024' THEN 'yellow'
	WHEN 'PRJ-2026-027' THEN 'green'
	WHEN 'PRJ-2026-028' THEN 'orange'
	WHEN 'PRJ-2026-029' THEN 'indigo'
	ELSE 'blue'
END
WHERE `color` IS NULL OR trim(`color`) = '';--> statement-breakpoint
CREATE UNIQUE INDEX `ux_projects_short_name` ON `projects` (`short_name`);
