CREATE TABLE "azure_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "azure_people_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "azure_person_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_azure_person_id_azure_people_id_fk" FOREIGN KEY ("azure_person_id") REFERENCES "public"."azure_people"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "users_azure_person_uq" ON "users" USING btree ("azure_person_id") WHERE "users"."azure_person_id" is not null;