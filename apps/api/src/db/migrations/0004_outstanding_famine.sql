CREATE TABLE "criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"metric_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"position" integer NOT NULL,
	"weight" numeric(6, 3),
	"source" text,
	"weight_s" numeric(5, 2),
	"weight_m" numeric(5, 2),
	"weight_l" numeric(5, 2),
	"project_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "criteria_kind_check" CHECK ("criteria"."kind" in ('fixed', 'manual')),
	CONSTRAINT "criteria_source_check" CHECK ("criteria"."source" is null or "criteria"."source" in ('free', 'projects')),
	CONSTRAINT "criteria_title_check" CHECK (char_length("criteria"."title") between 1 and 100),
	CONSTRAINT "criteria_fixed_check" CHECK ("criteria"."kind" <> 'fixed' or ("criteria"."weight" is not null and "criteria"."weight" between 1 and 100 and "criteria"."source" is null
        and "criteria"."weight_s" is null and "criteria"."weight_m" is null and "criteria"."weight_l" is null)),
	CONSTRAINT "criteria_manual_check" CHECK ("criteria"."kind" <> 'manual' or ("criteria"."source" is not null and "criteria"."weight_s" is not null and "criteria"."weight_m" is not null
        and "criteria"."weight_l" is not null and 1 <= "criteria"."weight_s" and "criteria"."weight_s" < "criteria"."weight_m" and "criteria"."weight_m" < "criteria"."weight_l"
        and "criteria"."weight_l" <= 100 and "criteria"."weight" is null and "criteria"."project_id" is null))
);
--> statement-breakpoint
CREATE TABLE "metric_job_titles" (
	"metric_id" uuid NOT NULL,
	"job_title_id" uuid NOT NULL,
	CONSTRAINT "metric_job_titles_metric_id_job_title_id_pk" PRIMARY KEY("metric_id","job_title_id")
);
--> statement-breakpoint
CREATE TABLE "metrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "metrics_title_check" CHECK (char_length("metrics"."title") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_metric_id_metrics_id_fk" FOREIGN KEY ("metric_id") REFERENCES "public"."metrics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "metric_job_titles" ADD CONSTRAINT "metric_job_titles_metric_id_metrics_id_fk" FOREIGN KEY ("metric_id") REFERENCES "public"."metrics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "metric_job_titles" ADD CONSTRAINT "metric_job_titles_job_title_id_job_titles_id_fk" FOREIGN KEY ("job_title_id") REFERENCES "public"."job_titles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "metrics" ADD CONSTRAINT "metrics_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "criteria_metric_idx" ON "criteria" USING btree ("metric_id");--> statement-breakpoint
CREATE INDEX "metrics_department_idx" ON "metrics" USING btree ("department_id");