CREATE TABLE "publication_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period_id" uuid NOT NULL,
	"employee_id" uuid,
	"department_id" uuid NOT NULL,
	"formula_version" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "publication_snapshots_period_employee_uq" UNIQUE NULLS NOT DISTINCT("period_id","employee_id"),
	CONSTRAINT "publication_snapshots_formula_check" CHECK (char_length("publication_snapshots"."formula_version") > 0)
);
--> statement-breakpoint
ALTER TABLE "publication_snapshots" ADD CONSTRAINT "publication_snapshots_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publication_snapshots" ADD CONSTRAINT "publication_snapshots_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "publication_snapshots_department_period_idx" ON "publication_snapshots" USING btree ("department_id","period_id");--> statement-breakpoint
-- hand-written: drizzle-kit does not know triggers.
-- publication_snapshots is append-only (docs/backend/02-data-model.md §7, INV-2): a published
-- result cannot be rewritten or erased, not even by the application role.
CREATE FUNCTION "publication_snapshots_reject_mutation"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'publication_snapshots is append-only' USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "publication_snapshots_append_only"
	BEFORE UPDATE OR DELETE ON "publication_snapshots"
	FOR EACH ROW EXECUTE FUNCTION "publication_snapshots_reject_mutation"();
