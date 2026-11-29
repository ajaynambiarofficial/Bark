CREATE TABLE "escalation_sheet_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escalation_id" uuid NOT NULL,
	"activity_id" uuid,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "team_email_mailbox" ADD COLUMN "sheets_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "escalation_sheet_outbox" ADD CONSTRAINT "escalation_sheet_outbox_escalation_id_escalations_id_fk" FOREIGN KEY ("escalation_id") REFERENCES "public"."escalations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalation_sheet_outbox" ADD CONSTRAINT "escalation_sheet_outbox_activity_id_escalation_activity_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."escalation_activity"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "escalation_sheet_outbox_pending_idx" ON "escalation_sheet_outbox" USING btree ("status","next_attempt_at","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "escalation_sheet_outbox_activity_unique" ON "escalation_sheet_outbox" USING btree ("activity_id");