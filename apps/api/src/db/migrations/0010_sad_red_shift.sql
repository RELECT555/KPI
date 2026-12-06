ALTER TABLE "azure_people" ADD COLUMN "avatar" "bytea";--> statement-breakpoint
ALTER TABLE "azure_people" ADD COLUMN "avatar_type" text;--> statement-breakpoint
ALTER TABLE "azure_people" ADD COLUMN "avatar_fetched_at" timestamp with time zone;