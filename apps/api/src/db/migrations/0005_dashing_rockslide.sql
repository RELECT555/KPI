CREATE TABLE "review_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"criterion_kind" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"title" text,
	"project_id" uuid,
	"size" text,
	"self_score" numeric(5, 2),
	"manager_score" numeric(5, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_items_kind_check" CHECK ("review_items"."criterion_kind" in ('fixed', 'manual')),
	CONSTRAINT "review_items_size_check" CHECK ("review_items"."size" is null or "review_items"."size" in ('S', 'M', 'L')),
	CONSTRAINT "review_items_self_score_check" CHECK ("review_items"."self_score" is null or "review_items"."self_score" between 0 and 100),
	CONSTRAINT "review_items_manager_score_check" CHECK ("review_items"."manager_score" is null or "review_items"."manager_score" between 0 and 100),
	CONSTRAINT "review_items_title_check" CHECK ("review_items"."title" is null or char_length("review_items"."title") <= 200),
	CONSTRAINT "review_items_fixed_shape_check" CHECK ("review_items"."criterion_kind" <> 'fixed' or ("review_items"."title" is null and "review_items"."project_id" is null and "review_items"."size" is null))
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"self_comment" text DEFAULT '' NOT NULL,
	"manager_comment" text DEFAULT '' NOT NULL,
	"return_comment" text,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_status_check" CHECK ("reviews"."status" in ('draft', 'submitted', 'reviewed')),
	CONSTRAINT "reviews_draft_check" CHECK ("reviews"."status" <> 'draft' or "reviews"."reviewed_at" is null),
	CONSTRAINT "reviews_reviewed_check" CHECK ("reviews"."status" <> 'reviewed' or "reviews"."reviewed_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_criterion_id_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."criteria"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_items_review_idx" ON "review_items" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "review_items_criterion_idx" ON "review_items" USING btree ("criterion_id");--> statement-breakpoint
CREATE UNIQUE INDEX "review_items_fixed_uq" ON "review_items" USING btree ("review_id","criterion_id") WHERE "review_items"."criterion_kind" = 'fixed';--> statement-breakpoint
CREATE UNIQUE INDEX "review_items_project_uq" ON "review_items" USING btree ("review_id","criterion_id","project_id") WHERE "review_items"."project_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_period_employee_uq" ON "reviews" USING btree ("period_id","employee_id");--> statement-breakpoint
CREATE INDEX "reviews_department_period_idx" ON "reviews" USING btree ("department_id","period_id");