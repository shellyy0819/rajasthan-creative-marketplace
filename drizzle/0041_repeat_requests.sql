CREATE TABLE "workshop_repeat_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"workshop_id" text NOT NULL,
	"workshop_title" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"message" text,
	"verified_at" timestamp with time zone,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"code_attempts" integer DEFAULT 0 NOT NULL,
	"code_sent_at" timestamp with time zone,
	"code_sends" integer DEFAULT 0 NOT NULL,
	"mail_state" text DEFAULT 'not_sent' NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "workshop_repeat_requests_kind_valid" CHECK ("workshop_repeat_requests"."kind" in ('again', 'next')),
	CONSTRAINT "workshop_repeat_requests_mail_state_valid" CHECK ("workshop_repeat_requests"."mail_state" in ('sent', 'sent_to_team', 'not_sent'))
);
--> statement-breakpoint
CREATE INDEX "workshop_repeat_requests_workshop_idx" ON "workshop_repeat_requests" USING btree ("workshop_id","created_at");--> statement-breakpoint
CREATE INDEX "workshop_repeat_requests_email_idx" ON "workshop_repeat_requests" USING btree ("email","created_at");