CREATE FUNCTION public.admin_list_bookings(
    p_search text DEFAULT NULL,
    p_room text DEFAULT NULL,
    p_status text DEFAULT NULL,
    p_date_from date DEFAULT NULL,
    p_date_to date DEFAULT NULL,
    p_page integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();
    v_search text := nullif(lower(btrim(p_search)), '');
    v_room text := nullif(btrim(p_room), '');
    v_status text := nullif(btrim(p_status), '');
    v_now timestamp := statement_timestamp()
        AT TIME ZONE 'Asia/Yekaterinburg';
    v_result jsonb;
BEGIN

    -- Administrator access only
    IF v_actor IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_actor
          AND role = 'admin'
    ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '42501',
            MESSAGE = 'ACCESS_DENIED';
    END IF;

    -- Validate filters
    IF p_page IS NULL
        OR p_page < 0
        OR char_length(v_search) > 100
        OR char_length(v_room) > 50
        OR (
            v_status IS NOT NULL
            AND v_status NOT IN (
                'upcoming',
                'active',
                'completed',
                'cancelled'
            )
        )
        OR (
            p_date_from IS NOT NULL
            AND p_date_to IS NOT NULL
            AND p_date_from > p_date_to
        )
    THEN
        RAISE EXCEPTION 'INVALID_FILTER';
    END IF;

    WITH all_bookings AS (

        -- Current and completed bookings
        SELECT
            b.id AS booking_id,
            b.user_id,
            p.username,
            b.room_id,
            b.target,
            b.mode,
            b.booking_date::date AS booking_date,
            b.booking_time,
            b.hours,
            b.created_at,

            lower(b.occupied_period) AS start_at,
            upper(b.occupied_period) AS end_at,

            CASE
                WHEN upper(b.occupied_period) <= v_now
                    THEN 'completed'
                WHEN lower(b.occupied_period) <= v_now
                    THEN 'active'
                ELSE 'upcoming'
            END AS status,

            payment.paid_kopecks::text AS paid_kopecks,

            NULL::text AS refund_kopecks,
            NULL::integer AS refund_percent,
            NULL::timestamptz AS cancelled_at,
            NULL::text AS cancelled_by_role,
            NULL::text AS cancelled_by_username

        FROM public.bookings b

        LEFT JOIN public.profiles p
            ON p.id = b.user_id

        LEFT JOIN LATERAL (
            SELECT
                CASE
                    WHEN count(*) = 1
                        AND sum(t.amount_kopecks) < 0
                    THEN -sum(t.amount_kopecks)
                    ELSE NULL
                END AS paid_kopecks
            FROM public.wallet_transactions t
            WHERE t.user_id = b.user_id
              AND t.operation_type = 'booking_payment'
              AND t.description =
                  'Оплата бронирования: ' || b.id::text
        ) payment ON true

        UNION ALL

        -- Archived cancellations
        SELECT
            c.booking_id,
            c.user_id,
            p.username,
            c.booking_data ->> 'room_id',
            c.booking_data ->> 'target',
            c.booking_data ->> 'mode',

            (c.booking_data ->> 'booking_date')::date,
            c.booking_data ->> 'booking_time',
            (c.booking_data ->> 'hours')::integer,
            (c.booking_data ->> 'created_at')::timestamptz,

            (c.booking_data ->> 'booking_date')::date
                + (c.booking_data ->> 'booking_time')::time,

            (c.booking_data ->> 'booking_date')::date
                + (c.booking_data ->> 'booking_time')::time
                + make_interval(
                    hours => (c.booking_data ->> 'hours')::integer
                ),

            'cancelled'::text,
            c.paid_kopecks::text,
            c.refund_kopecks::text,
            c.refund_percent,
            c.cancelled_at,
            c.cancelled_by_role,
            actor.username

        FROM public.booking_cancellations c

        LEFT JOIN public.profiles p
            ON p.id = c.user_id

        LEFT JOIN public.profiles actor
            ON actor.id = c.cancelled_by
    ),

    filtered AS (
        SELECT *
        FROM all_bookings b
        WHERE (
            v_search IS NULL
            OR strpos(
                lower(coalesce(b.username, '')),
                v_search
            ) > 0
        )
        AND (
            v_room IS NULL
            OR b.room_id = v_room
        )
        AND (
            v_status IS NULL
            OR b.status = v_status
        )
        AND (
            p_date_from IS NULL
            OR b.booking_date >= p_date_from
        )
        AND (
            p_date_to IS NULL
            OR b.booking_date <= p_date_to
        )
    ),

    page_rows AS (
        SELECT *
        FROM filtered
        ORDER BY created_at DESC, booking_id DESC
        LIMIT 20
        OFFSET (p_page::bigint * 20)
    ),

    statistics AS (
        SELECT
            count(*) AS total,

            count(*) FILTER (
                WHERE status = 'upcoming'
            ) AS upcoming,

            count(*) FILTER (
                WHERE status = 'active'
            ) AS active,

            count(*) FILTER (
                WHERE status = 'completed'
            ) AS completed,

            count(*) FILTER (
                WHERE status = 'cancelled'
            ) AS cancelled,

            count(*) FILTER (
                WHERE booking_date = v_now::date
                  AND status <> 'cancelled'
            ) AS today

        FROM all_bookings
    )

    SELECT jsonb_build_object(
        'items', coalesce(
            (
                SELECT jsonb_agg(
                    to_jsonb(r)
                    ORDER BY r.created_at DESC,
                             r.booking_id DESC
                )
                FROM page_rows r
            ),
            '[]'::jsonb
        ),
        'total', (SELECT count(*) FROM filtered),
        'page', p_page,
        'page_size', 20,
        'stats', (SELECT to_jsonb(s) FROM statistics s)
    )
    INTO v_result;

    RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION
    public.admin_list_bookings(
        text,text,text,date,date,integer
    )
    FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.admin_list_bookings(
        text,text,text,date,date,integer
    )
    TO authenticated;