CREATE TABLE "catalog_sync_state" (
  "sku" varchar(80) PRIMARY KEY NOT NULL,
  "sheet_name" varchar(80) NOT NULL,
  "sheet_row" integer NOT NULL,
  "synced_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "last_synced_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_error" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
