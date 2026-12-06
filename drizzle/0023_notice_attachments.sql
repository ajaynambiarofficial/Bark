ALTER TABLE "notices" ADD COLUMN "attachment_metadata" jsonb DEFAULT '[]'::jsonb NOT NULL;
