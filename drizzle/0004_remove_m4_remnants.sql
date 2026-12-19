-- Remove remnants of the postponed online lookup (M4); evidence of kind "api" never existed in the app.
DELETE FROM `evidence` WHERE `kind` = 'api';--> statement-breakpoint
DROP TABLE `delay_check`;--> statement-breakpoint
ALTER TABLE `evidence` DROP COLUMN `api_raw`;--> statement-breakpoint
ALTER TABLE `journey` DROP COLUMN `booking_link`;