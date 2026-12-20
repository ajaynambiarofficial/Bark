CREATE TABLE "workspace_sheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"spreadsheet_id" varchar(128) NOT NULL,
	"sheet_gid" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_sheets" ADD CONSTRAINT "workspace_sheets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_sheets" ADD CONSTRAINT "workspace_sheets_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_sheets_active_name_unique" ON "workspace_sheets" USING btree (lower("name")) WHERE "workspace_sheets"."active" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_sheets_active_target_unique" ON "workspace_sheets" USING btree ("spreadsheet_id","sheet_gid") WHERE "workspace_sheets"."active" = true;--> statement-breakpoint
CREATE INDEX "workspace_sheets_active_name_idx" ON "workspace_sheets" USING btree ("active","name");
--> statement-breakpoint
INSERT INTO "permissions" ("key", "description", "module") VALUES
	('workspace:view', 'workspace view', 'workspace'),
	('workspace:manage', 'workspace manage', 'workspace')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role_row."id", permission_row."id"
FROM "roles" AS role_row
CROSS JOIN "permissions" AS permission_row
WHERE permission_row."key" = 'workspace:view'
	AND role_row."key" <> 'outsource-agent'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role_row."id", permission_row."id"
FROM "roles" AS role_row
CROSS JOIN "permissions" AS permission_row
WHERE permission_row."key" = 'workspace:manage'
	AND role_row."key" IN ('sales-team-lead', 'sales-manager', 'zonal-head', 'clinic-manager', 'central-management', 'system-administrator', 'god')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
