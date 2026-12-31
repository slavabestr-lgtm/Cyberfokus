-- SEC-002: Harden trigger function security.

ALTER FUNCTION public.handle_new_user()
SET search_path TO '';

REVOKE EXECUTE
ON FUNCTION public.handle_new_user(),
            public.prepare_booking()
FROM PUBLIC, anon, authenticated;
