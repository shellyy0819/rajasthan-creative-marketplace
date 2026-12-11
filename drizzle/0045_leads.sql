CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"path" text NOT NULL,
	"params" jsonb NOT NULL,
	"actor" text NOT NULL,
	"dedupe_key" text NOT NULL,
	CONSTRAINT "leads_path_valid" CHECK ("leads"."path" in ('/', '/workshops'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "leads_dedupe_idx" ON "leads" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "leads_created_idx" ON "leads" USING btree ("created_at");