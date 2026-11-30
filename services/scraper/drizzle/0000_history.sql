CREATE TABLE `reports` (
  `id` text PRIMARY KEY NOT NULL,
  `owner_hash` text NOT NULL,
  `url` text NOT NULL,
  `week` text NOT NULL,
  `period` text NOT NULL,
  `report_json` text NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reports_owner_updated_idx` ON `reports` (`owner_hash`, `updated_at`);
