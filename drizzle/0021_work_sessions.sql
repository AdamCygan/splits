CREATE TABLE "work_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"start_time" text NOT NULL,
	"end_time" text,
	"running" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_sessions_end" CHECK ("work_sessions"."running" = ("work_sessions"."end_time" is null))
);
--> statement-breakpoint
ALTER TABLE "workspace_settings" ADD COLUMN "track_work_time" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "work_sessions_workspace_date" ON "work_sessions" USING btree ("workspace_id","work_date");--> statement-breakpoint
CREATE UNIQUE INDEX "work_sessions_one_running" ON "work_sessions" USING btree ("user_id") WHERE "work_sessions"."running";