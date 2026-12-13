CREATE TABLE "weights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"name" text NOT NULL,
	"percent" numeric(5, 2) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weights_name_check" CHECK (char_length("weights"."name") between 1 and 50),
	CONSTRAINT "weights_percent_check" CHECK ("weights"."percent" between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "review_items" ADD COLUMN "weight_id" uuid;--> statement-breakpoint
ALTER TABLE "review_items" ADD COLUMN "weight" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "review_items" ADD COLUMN "added_by" text DEFAULT 'employee' NOT NULL;--> statement-breakpoint
ALTER TABLE "weights" ADD CONSTRAINT "weights_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "weights_department_name_lower_uq" ON "weights" USING btree ("department_id",lower("name"));--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_weight_id_weights_id_fk" FOREIGN KEY ("weight_id") REFERENCES "public"."weights"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_items_weight_idx" ON "review_items" USING btree ("weight_id");--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_added_by_check" CHECK ("review_items"."added_by" in ('employee', 'manager'));--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_weight_check" CHECK ("review_items"."weight" is null or "review_items"."weight" between 1 and 100);--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_fixed_weight_check" CHECK ("review_items"."criterion_kind" <> 'fixed' or ("review_items"."weight_id" is null and "review_items"."weight" is null));
--> statement-breakpoint
-- hand-written: the three-value S/M/L scale of every department becomes three entries of its weight dictionary.
INSERT INTO "weights" ("department_id", "name", "percent")
SELECT ws."department_id", v."name", v."percent"
FROM "weight_scales" ws
CROSS JOIN LATERAL (VALUES ('S', ws."s"), ('M', ws."m"), ('L', ws."l")) AS v("name", "percent")
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- hand-written: a position that had a size now carries the matching weight and the percent its criterion had copied,
-- so every existing result stays what it was. The `size` and `weight_*` columns stay until a later migration.
UPDATE "review_items" ri
SET "weight_id" = w."id",
    "weight" = CASE ri."size" WHEN 'S' THEN c."weight_s" WHEN 'M' THEN c."weight_m" ELSE c."weight_l" END
FROM "reviews" r, "criteria" c, "weights" w
WHERE ri."size" IS NOT NULL
  AND ri."criterion_kind" = 'manual'
  AND r."id" = ri."review_id"
  AND c."id" = ri."criterion_id"
  AND w."department_id" = r."department_id"
  AND w."name" = ri."size";
