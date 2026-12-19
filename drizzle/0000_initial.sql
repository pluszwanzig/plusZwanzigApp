CREATE TABLE `booking` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_number` text,
	`ticket_code` text,
	`booked_at` text,
	`total_price_cents` integer,
	`traveler_name` text,
	`import_source` text NOT NULL,
	`sources` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `booking_order_ticket_uq` ON `booking` (`order_number`,`ticket_code`);--> statement-breakpoint
CREATE TABLE `delay_check` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`leg_id` integer NOT NULL,
	`station_eva` integer NOT NULL,
	`window_start` text NOT NULL,
	`window_end` text NOT NULL,
	`state` text DEFAULT 'planned' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_attempt_at` text,
	`evidence_id` integer,
	FOREIGN KEY (`leg_id`) REFERENCES `leg`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`evidence_id`) REFERENCES `evidence`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `delay_check_leg_idx` ON `delay_check` (`leg_id`);--> statement-breakpoint
CREATE INDEX `delay_check_state_idx` ON `delay_check` (`state`);--> statement-breakpoint
CREATE TABLE `evidence` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`journey_id` integer NOT NULL,
	`kind` text NOT NULL,
	`file_path` text,
	`text` text,
	`recorded_at` text NOT NULL,
	`delay_minutes` integer,
	`cancelled` integer DEFAULT false NOT NULL,
	`api_raw` text,
	FOREIGN KEY (`journey_id`) REFERENCES `journey`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `evidence_journey_idx` ON `evidence` (`journey_id`);--> statement-breakpoint
CREATE TABLE `journey` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`booking_id` integer NOT NULL,
	`from_name` text NOT NULL,
	`from_eva` integer,
	`to_name` text NOT NULL,
	`to_eva` integer,
	`via` text,
	`offer` text,
	`travel_class` integer,
	`discount` text,
	`printed_valid_from` text NOT NULL,
	`printed_valid_until` text NOT NULL,
	`travel_date` text NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`release_reason` text,
	`release_date` text,
	`release_automatic` integer,
	`redeemed_at` text,
	`redeemed_previous` text,
	`booking_link` text,
	`delay_rule_quote` text,
	`last_opened_at` text,
	`sources` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `booking`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `journey_booking_idx` ON `journey` (`booking_id`);--> statement-breakpoint
CREATE INDEX `journey_status_idx` ON `journey` (`status`);--> statement-breakpoint
CREATE TABLE `leg` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`journey_id` integer NOT NULL,
	`position` integer NOT NULL,
	`category` text NOT NULL,
	`number` text NOT NULL,
	`departure_name` text,
	`departure_eva` integer,
	`departure_planned` text,
	`departure_platform` text,
	`arrival_name` text,
	`arrival_eva` integer,
	`arrival_planned` text,
	`arrival_platform` text,
	`train_bound` integer DEFAULT false NOT NULL,
	`coach` text,
	`seat` text,
	`reservation_number` text,
	`sources` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`journey_id`) REFERENCES `journey`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leg_journey_position_uq` ON `leg` (`journey_id`,`position`);--> statement-breakpoint
CREATE TABLE `setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `station` (
	`eva` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`search_name` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `station_search_idx` ON `station` (`search_name`);--> statement-breakpoint
CREATE TABLE `ticket_document` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`booking_id` integer NOT NULL,
	`kind` text NOT NULL,
	`file_path` text NOT NULL,
	`sha256` text NOT NULL,
	`barcode_raw` blob,
	`imported_at` text NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `booking`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ticket_document_booking_idx` ON `ticket_document` (`booking_id`);