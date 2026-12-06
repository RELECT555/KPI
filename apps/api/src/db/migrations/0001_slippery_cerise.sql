CREATE TABLE "record_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid,
	"record_type" text NOT NULL,
	"record_id" uuid NOT NULL,
	"record_version" integer,
	"actor_id" uuid NOT NULL,
	"origin" text NOT NULL,
	"kind" text NOT NULL,
	"delta" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "record_changes_origin_check" CHECK ("record_changes"."origin" in ('user', 'system', 'reset')),
	CONSTRAINT "record_changes_kind_check" CHECK ("record_changes"."kind" in ('created', 'updated', 'deleted', 'submitted', 'reviewed', 'returned', 'published'))
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_titles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"external_id" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weight_scales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"s" numeric(5, 2) NOT NULL,
	"m" numeric(5, 2) NOT NULL,
	"l" numeric(5, 2) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weight_scales_department_id_unique" UNIQUE("department_id"),
	CONSTRAINT "weight_scales_order_check" CHECK (1 <= "weight_scales"."s" and "weight_scales"."s" < "weight_scales"."m" and "weight_scales"."m" < "weight_scales"."l" and "weight_scales"."l" <= 100)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"role" text NOT NULL,
	"is_admin" boolean DEFAULT false NOT NULL,
	"department_id" uuid,
	"job_title_id" uuid,
	"auth_provider" text DEFAULT 'local' NOT NULL,
	"external_id" text,
	"password_hash" text,
	"session_epoch" integer DEFAULT 0 NOT NULL,
	"deactivated_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_shape_check" CHECK (("users"."department_id" is null and "users"."is_admin" and "users"."job_title_id" is null)
        or ("users"."role" = 'employee' and "users"."department_id" is not null and "users"."job_title_id" is not null)
        or ("users"."role" = 'manager' and "users"."department_id" is not null and "users"."job_title_id" is null))
);
--> statement-breakpoint
ALTER TABLE "job_titles" ADD CONSTRAINT "job_titles_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weight_scales" ADD CONSTRAINT "weight_scales_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_job_title_id_job_titles_id_fk" FOREIGN KEY ("job_title_id") REFERENCES "public"."job_titles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "record_changes_record_idx" ON "record_changes" USING btree ("record_type","record_id","created_at");--> statement-breakpoint
CREATE INDEX "record_changes_department_idx" ON "record_changes" USING btree ("department_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "departments_name_lower_uq" ON "departments" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "job_titles_department_name_lower_uq" ON "job_titles" USING btree ("department_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "projects_department_external_uq" ON "projects" USING btree ("department_id","external_id") WHERE "projects"."external_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_uq" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "users_provider_external_uq" ON "users" USING btree ("auth_provider","external_id") WHERE "users"."external_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "users_one_manager_per_department_uq" ON "users" USING btree ("department_id") WHERE "users"."role" = 'manager' and "users"."deactivated_at" is null;