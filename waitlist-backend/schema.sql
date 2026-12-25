-- Run ONLY in a newly verified, dedicated FREE waitlist-only Supabase project.
-- Never run this in any VoxAssist clinical/patient database. No provider data.
CREATE TABLE IF NOT EXISTS public.voxassist_waitlist_v1 (
  email_normalized text PRIMARY KEY CHECK (
    email_normalized = lower(btrim(email_normalized))
    AND octet_length(email_normalized) BETWEEN 3 AND 254
    AND email_normalized ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  ),
  role text CHECK (role IN ('clinic administration','practice operations','technology','other')),
  consent boolean NOT NULL CHECK (consent IS TRUE),
  joined_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.voxassist_waitlist_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.voxassist_waitlist_v1 FROM PUBLIC, anon, authenticated;
-- No public SELECT/INSERT policy, no public table access.
-- Only a dedicated server key may execute this RPC, which returns no personal data.
CREATE OR REPLACE FUNCTION public.voxassist_waitlist_join_v1(p_email text, p_role text, p_consent boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_email IS NULL OR p_consent IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'invalid signup';
  END IF;
  -- Serialize admissions and cap stored entries. No user IP or tracking stored.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('voxassist_waitlist_v1'));
  IF (SELECT count(*) FROM public.voxassist_waitlist_v1) >= 2000 THEN
    RETURN FALSE;
  END IF;
  INSERT INTO public.voxassist_waitlist_v1(email_normalized, role, consent)
  VALUES (p_email, p_role, p_consent)
  ON CONFLICT (email_normalized) DO NOTHING;
  RETURN TRUE;
END;
$$;
REVOKE ALL ON FUNCTION public.voxassist_waitlist_join_v1(text,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voxassist_waitlist_join_v1(text,text,boolean) TO service_role;
