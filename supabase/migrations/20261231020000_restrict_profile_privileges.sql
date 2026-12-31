-- SEC-001: Remove unnecessary profile table privileges.
REVOKE TRUNCATE, TRIGGER, REFERENCES
ON TABLE public.profiles
FROM authenticated;
