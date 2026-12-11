CREATE TABLE `forward_deliveries` (
	`report_id` text PRIMARY KEY NOT NULL,
	`consented_at` integer NOT NULL,
	`state` text DEFAULT 'solicitado' NOT NULL,
	`dedupe_key` text,
	`recipient` text,
	`provider_id` text,
	`error_code` text,
	FOREIGN KEY (`report_id`) REFERENCES `reports`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `forward_deliveries_dedupe_key_unique` ON `forward_deliveries` (`dedupe_key`);