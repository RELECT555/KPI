CREATE TABLE "period_metrics" (
	"period_id" uuid NOT NULL,
	"metric_id" uuid NOT NULL,
	CONSTRAINT "period_metrics_period_id_metric_id_pk" PRIMARY KEY("period_id","metric_id")
);
--> statement-breakpoint
ALTER TABLE "periods" ADD COLUMN "legacy_metric_plan" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "period_metrics" ADD CONSTRAINT "period_metrics_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE cascade ON UPDATE no action;