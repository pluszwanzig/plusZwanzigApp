-- The screenshot import was removed. Journeys from it are kept as "typed in";
-- the stored screenshot is dropped (the app cleans up the file on start).
UPDATE `booking` SET `import_source` = 'manual' WHERE `import_source` = 'screenshot';--> statement-breakpoint
DELETE FROM `ticket_document` WHERE `kind` = 'screenshot';--> statement-breakpoint
UPDATE `booking` SET `sources` = replace(`sources`, '"ocr"', '"manual"') WHERE `sources` LIKE '%"ocr"%';--> statement-breakpoint
UPDATE `journey` SET `sources` = replace(`sources`, '"ocr"', '"manual"') WHERE `sources` LIKE '%"ocr"%';--> statement-breakpoint
UPDATE `leg` SET `sources` = replace(`sources`, '"ocr"', '"manual"') WHERE `sources` LIKE '%"ocr"%';
