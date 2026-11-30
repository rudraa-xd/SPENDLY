CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`opening_balance_paise` integer NOT NULL,
	`balance_paise` integer NOT NULL,
	`savings_paise` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'INR' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	CONSTRAINT "chk_accounts_opening_non_neg" CHECK("accounts"."opening_balance_paise" >= 0),
	CONSTRAINT "chk_accounts_balance_non_neg" CHECK("accounts"."balance_paise" >= 0),
	CONSTRAINT "chk_accounts_savings_non_neg" CHECK("accounts"."savings_paise" >= 0),
	CONSTRAINT "chk_accounts_currency_inr" CHECK("accounts"."currency" = 'INR')
);
--> statement-breakpoint
CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `savings_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`note` text,
	`transaction_id` text NOT NULL,
	`occurred_at` text NOT NULL,
	`month_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "chk_sav_amount_pos" CHECK("savings_entries"."amount_paise" > 0),
	CONSTRAINT "chk_sav_kind" CHECK("savings_entries"."kind" IN ('DEPOSIT', 'RELEASE'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `savings_entries_transaction_id_unique` ON `savings_entries` (`transaction_id`);--> statement-breakpoint
CREATE INDEX `idx_sav_account_month` ON `savings_entries` (`account_id`,`month_key`,"occurred_at" desc);--> statement-breakpoint
CREATE INDEX `idx_sav_month_occurred` ON `savings_entries` (`month_key`,"occurred_at" desc);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`kind` text NOT NULL,
	`source` text DEFAULT 'MANUAL' NOT NULL,
	`amount_paise` integer NOT NULL,
	`reason` text NOT NULL,
	`occurred_at` text NOT NULL,
	`month_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "chk_txn_amount_pos" CHECK("transactions"."amount_paise" > 0),
	CONSTRAINT "chk_txn_kind" CHECK("transactions"."kind" IN ('ADD', 'WITHDRAW')),
	CONSTRAINT "chk_txn_source" CHECK("transactions"."source" IN ('MANUAL', 'SAVINGS_TRANSFER', 'SAVINGS_RELEASE'))
);
--> statement-breakpoint
CREATE INDEX `idx_txn_account_month` ON `transactions` (`account_id`,`month_key`,"occurred_at" desc);--> statement-breakpoint
CREATE INDEX `idx_txn_month_occurred` ON `transactions` (`month_key`,"occurred_at" desc);--> statement-breakpoint
CREATE INDEX `idx_txn_account_kind` ON `transactions` (`account_id`,`kind`,`source`);