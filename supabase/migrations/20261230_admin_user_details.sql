BEGIN;

CREATE FUNCTION public.admin_get_user_details(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_result jsonb;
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

    SELECT jsonb_build_object(
        'user_id', p.id,
        'username', p.username,
        'role', p.role,
        'balance_kopecks', w.balance_kopecks,

        'bookings', COALESCE((
            SELECT jsonb_agg(to_jsonb(b)
                ORDER BY b.booking_date DESC, b.booking_time DESC, b.id DESC)
            FROM (
                SELECT id, room_id, target, mode,
                       booking_date, booking_time, hours
                FROM public.bookings
                WHERE user_id = p_user_id
                ORDER BY booking_date DESC, booking_time DESC, id DESC
                LIMIT 20
            ) b
        ), '[]'::jsonb),

        'transactions', COALESCE((
            SELECT jsonb_agg(to_jsonb(t)
                ORDER BY t.created_at DESC, t.id DESC)
            FROM (
                SELECT id, amount_kopecks, operation_type,
                       description, created_at
                FROM public.wallet_transactions
                WHERE user_id = p_user_id
                ORDER BY created_at DESC, id DESC
                LIMIT 20
            ) t
        ), '[]'::jsonb)
    )
    INTO v_result
    FROM public.profiles p
    LEFT JOIN public.wallets w ON w.user_id = p.id
    WHERE p.id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'USER_NOT_FOUND';
    END IF;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION
public.admin_get_user_details(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.admin_get_user_details(uuid)
TO authenticated;

COMMIT;