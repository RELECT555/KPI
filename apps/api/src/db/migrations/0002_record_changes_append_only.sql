-- hand-written: drizzle-kit does not know triggers.
-- record_changes is append-only (docs/backend/02-data-model.md §8, INV-7): the
-- audit trail cannot be rewritten or erased, not even by the application role.
CREATE FUNCTION "record_changes_reject_mutation"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'record_changes is append-only' USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "record_changes_append_only"
	BEFORE UPDATE OR DELETE ON "record_changes"
	FOR EACH ROW EXECUTE FUNCTION "record_changes_reject_mutation"();
