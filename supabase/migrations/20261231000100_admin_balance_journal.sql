CREATE FUNCTION public.admin_list_balance_adjustments(
    p_client text DEFAULT NULL,
    p_admin text DEFAULT NULL,
    p_operation_type text DEFAULT NULL,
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
    v_client text := nullif(lower(btrim(p_client)), '');
    v_admin text := nullif(lower(btrim(p_admin)), '');
    v_operation text := nullif(btrim(p_operation_type), '');
    v_result jsonb;
BEGIN
    -- Admin access only
    IF v_actor IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_actor AND role = 'admin'
    ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '42501',
            MESSAGE = 'ACCESS_DENIED';
    END IF;

    -- Validate filters and pagination
    IF p_page IS NULL OR p_page < 0
       OR char_length(v_client) > 100
       OR char_length(v_admin) > 100
       OR (
           v_operation IS NOT NULL
           AND v_operation NOT IN ('admin_credit', 'admin_debit')
       )
    THEN
        RAISE EXCEPTION 'INVALID_FILTER';
    END IF;

    WITH filtered AS NOT MATERIALIZED (
        SELECT
            a.request_id,
            a.actor_id,
            ap.username AS actor_username,
            a.user_id,
            cp.username AS client_username,
            a.amount_kopecks,
            a.reason,
            a.balance_before::text AS balance_before,
            a.balance_after::text AS balance_after,
            a.transaction_id,
            a.created_at,
            CASE
                WHEN a.amount_kopecks > 0 THEN 'admin_credit'
                ELSE 'admin_debit'
            END AS operation_type
        FROM public.admin_balance_adjustments a
        LEFT JOIN public.profiles ap ON ap.id = a.actor_id
        LEFT JOIN public.profiles cp ON cp.id = a.user_id
        WHERE (
            v_client IS NULL
            OR strpos(lower(coalesce(cp.username, '')), v_client) > 0
            OR a.user_id::text = v_client
        )
        AND (
            v_admin IS NULL
            OR strpos(lower(coalesce(ap.username, '')), v_admin) > 0
            OR a.actor_id::text = v_admin
        )
        AND (
            v_operation IS NULL
            OR (v_operation = 'admin_credit' AND a.amount_kopecks > 0)
            OR (v_operation = 'admin_debit' AND a.amount_kopecks < 0)
        )
    ),
    page_rows AS (
        SELECT *
        FROM filtered
        ORDER BY created_at DESC, request_id DESC
        LIMIT 20
        OFFSET (p_page::bigint * 20)
    )
    SELECT jsonb_build_object(
        'items', coalesce(
            (
                SELECT jsonb_agg(
                    to_jsonb(p)
                    ORDER BY p.created_at DESC, p.request_id DESC
                )
                FROM page_rows p
            ),
            '[]'::jsonb
        ),
        'total', (SELECT count(*) FROM filtered),
        'page', p_page,
        'page_size', 20
    )
    INTO v_result;

    RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION
    public.admin_list_balance_adjustments(text,text,text,integer)
    FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.admin_list_balance_adjustments(text,text,text,integer)
    TO authenticated;