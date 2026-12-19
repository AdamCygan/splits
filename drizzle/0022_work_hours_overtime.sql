ALTER TABLE "work_sessions" ADD COLUMN "kind" text DEFAULT 'regular' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_settings" ADD COLUMN "work_start" text;--> statement-breakpoint
ALTER TABLE "workspace_settings" ADD COLUMN "work_end" text;