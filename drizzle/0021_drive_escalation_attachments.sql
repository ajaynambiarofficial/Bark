ALTER TABLE team_email_mailbox
  ADD COLUMN drive_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN drive_folder_id varchar(128);
