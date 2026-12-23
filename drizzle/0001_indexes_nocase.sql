-- Merge categories that differ only by case before the case-insensitive unique index exists.
INSERT OR IGNORE INTO tip_categories (tip_id, category_id)
SELECT tc.tip_id, (SELECT k.id FROM categories k WHERE lower(k.name) = lower(c.name) ORDER BY k.is_preset DESC, k.rowid LIMIT 1)
FROM tip_categories tc JOIN categories c ON c.id = tc.category_id;--> statement-breakpoint
DELETE FROM categories WHERE id <> (SELECT k.id FROM categories k WHERE lower(k.name) = lower(categories.name) ORDER BY k.is_preset DESC, k.rowid LIMIT 1);--> statement-breakpoint
CREATE UNIQUE INDEX `categories_name_nocase` ON `categories` ("name" COLLATE NOCASE);--> statement-breakpoint
CREATE INDEX `tips_status_created_idx` ON `tips` (`status`,"created_at" DESC,`id`);--> statement-breakpoint
CREATE INDEX `tips_media_status_idx` ON `tips` (`media_path`,`status`);--> statement-breakpoint
CREATE INDEX `tips_thumb_status_idx` ON `tips` (`thumb_path`,`status`);