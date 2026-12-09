ALTER TABLE "users" ADD COLUMN "roles" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
-- Dotychczasowa jedna rola → suma flag: klient 1, manager 1|2 = 3, administrator 1|4 = 5.
UPDATE "users" SET "roles" = CASE "role" WHEN 'admin' THEN 5 WHEN 'manager' THEN 3 ELSE 1 END;--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_roles_valid" CHECK ("users"."roles" between 1 and 7 and "users"."roles" & 1 = 1);--> statement-breakpoint
DROP TYPE "public"."user_role";