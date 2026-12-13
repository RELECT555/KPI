CREATE TABLE "review_metrics" (
	"review_id" uuid NOT NULL,
	"metric_id" uuid NOT NULL,
	CONSTRAINT "review_metrics_review_id_metric_id_pk" PRIMARY KEY("review_id","metric_id")
);
--> statement-breakpoint
ALTER TABLE "review_metrics" ADD CONSTRAINT "review_metrics_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_metrics" ADD CONSTRAINT "review_metrics_metric_id_metrics_id_fk" FOREIGN KEY ("metric_id") REFERENCES "public"."metrics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_metrics_metric_idx" ON "review_metrics" USING btree ("metric_id");
--> statement-breakpoint
-- Quarters that already have a metric plan derived each employee's metrics from the job title: keep exactly that
-- set, now stored per review. Quarters without a plan (legacy_metric_plan) still derive it and need no rows.
INSERT INTO "review_metrics" ("review_id", "metric_id")
SELECT r."id", pm."metric_id"
FROM "reviews" r
JOIN "periods" p ON p."id" = r."period_id" AND p."legacy_metric_plan" = false
JOIN "period_metrics" pm ON pm."period_id" = r."period_id"
JOIN "period_participants" pp ON pp."period_id" = r."period_id" AND pp."employee_id" = r."employee_id"
WHERE NOT EXISTS (SELECT 1 FROM "metric_job_titles" mj WHERE mj."metric_id" = pm."metric_id")
   OR EXISTS (SELECT 1 FROM "metric_job_titles" mj WHERE mj."metric_id" = pm."metric_id" AND mj."job_title_id" = pp."job_title_id")
ON CONFLICT DO NOTHING;
