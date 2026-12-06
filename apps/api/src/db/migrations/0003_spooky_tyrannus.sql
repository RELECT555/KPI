CREATE TABLE "period_participants" (
	"period_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"job_title_id" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "period_participants_period_id_employee_id_pk" PRIMARY KEY("period_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"quarter" integer NOT NULL,
	"title" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"deadline_on" date NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"published_at" timestamp with time zone,
	"published_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "periods_quarter_check" CHECK ("periods"."quarter" between 1 and 4),
	CONSTRAINT "periods_dates_check" CHECK ("periods"."starts_on" <= "periods"."ends_on"),
	CONSTRAINT "periods_status_check" CHECK ("periods"."status" in ('active', 'published')),
	CONSTRAINT "periods_published_check" CHECK ("periods"."status" <> 'published' or "periods"."published_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "period_participants" ADD CONSTRAINT "period_participants_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "period_participants" ADD CONSTRAINT "period_participants_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "periods" ADD CONSTRAINT "periods_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "periods" ADD CONSTRAINT "periods_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "periods_department_year_quarter_uq" ON "periods" USING btree ("department_id","year","quarter");--> statement-breakpoint
CREATE UNIQUE INDEX "periods_one_active_per_department_uq" ON "periods" USING btree ("department_id") WHERE "periods"."status" = 'active';