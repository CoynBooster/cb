-- Optional hardening for an EXISTING legacy schema; review on staging first.
-- Not applied automatically to the current website database during this repair.
-- Do not create legacy tables just to run this. No rows are deleted.
BEGIN;
DO $privacy$
BEGIN
  IF to_regclass('public.testimonials') IS NOT NULL THEN
    REVOKE ALL ON public.testimonials FROM anon, authenticated;
    -- Also revoke any preexisting column-level grants, not just table grants.
    EXECUTE (SELECT 'REVOKE SELECT (' || string_agg(quote_ident(attname), ',') ||
      ') ON public.testimonials FROM anon, authenticated'
      FROM pg_attribute WHERE attrelid='public.testimonials'::regclass AND attnum>0 AND NOT attisdropped);
    -- Server API redacts identity fields and computes moderation/verification data.
    -- Existing public row policy still controls approved-row visibility.
    GRANT SELECT (id, display_name, plan_label, comment, image_urls, country_code,
      country_name, country_flag, rating, created_at) ON public.testimonials TO anon, authenticated;
  END IF;
  IF to_regclass('public.testimonial_reactions') IS NOT NULL THEN
    REVOKE ALL ON public.testimonial_reactions FROM anon, authenticated;
    EXECUTE (SELECT 'REVOKE SELECT (' || string_agg(quote_ident(attname), ',') ||
      ') ON public.testimonial_reactions FROM anon, authenticated'
      FROM pg_attribute WHERE attrelid='public.testimonial_reactions'::regclass AND attnum>0 AND NOT attisdropped);
  END IF;
END
$privacy$;
COMMIT;
