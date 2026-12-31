BEGIN;

CREATE FUNCTION public.admin_list_users(
    p_search text DEFAULT '',
    p_limit integer DEFAULT 25,
    p_offset integer DEFAULT 0
)
RETURNS TABLE (
    user_id uuid,
    username text,
    role text,
    balance_kopecks bigint,
    booking_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role = 'admin'
    ) THEN
        RAISE EXCEPTION 'ACCESS_DENIED'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        p.username,
        p.role,
        w.balance_kopecks,
        (
            SELECT COUNT(*)
            FROM public.bookings b
            WHERE b.user_id = p.id
        )
    FROM public.profiles p
    LEFT JOIN public.wallets w ON w.user_id = p.id
    WHERE strpos(
        lower(COALESCE(p.username, '')),
        lower(trim(COALESCE(p_search, '')))
    ) > 0
    ORDER BY lower(COALESCE(p.username, '')), p.id
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 50)
    OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

REVOKE ALL ON FUNCTION
public.admin_list_users(text, integer, integer)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.admin_list_users(text, integer, integer)
TO authenticated;

COMMIT;