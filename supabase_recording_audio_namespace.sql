-- Experimental migration; test with a disposable synthetic database first.
-- DO NOT run against a real clinic database. This is not a security certification.
-- Existing metadata may contain legacy record-only keys. They are refused by the
-- application. No automatic object copy, rename, backfill, or deletion is performed.
-- NOT VALID means existing rows are not scanned/relabelled. New/updated rows must
-- obey the owner namespace; old incompatible rows need a reviewed migration.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'recordings_audio_owner_namespace'
      AND conrelid = 'recordings'::regclass
  ) THEN
    ALTER TABLE recordings ADD CONSTRAINT recordings_audio_owner_namespace CHECK (
      audio_storage_key IS NULL OR (
        user_id IS NOT NULL AND external_id IS NOT NULL
        AND external_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND audio_storage_key ~ (
          '^recordings/' || user_id::text || '/' || external_id || '/' || external_id || '[.][a-z0-9]{1,10}$'
        )
      )
    ) NOT VALID;
  END IF;
END $$;
