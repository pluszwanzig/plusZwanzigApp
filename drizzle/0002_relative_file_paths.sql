-- Store file paths relative to the app folder ("tickets/x.pdf" instead of "file:///data/user/0/…/files/tickets/x.pdf").
UPDATE `ticket_document` SET `file_path` = substr(`file_path`, instr(`file_path`, '/files/') + 7) WHERE `file_path` LIKE 'file://%/files/%';--> statement-breakpoint
UPDATE `evidence` SET `file_path` = substr(`file_path`, instr(`file_path`, '/files/') + 7) WHERE `file_path` LIKE 'file://%/files/%';
