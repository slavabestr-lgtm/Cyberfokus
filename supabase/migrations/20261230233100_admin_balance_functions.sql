BEGIN;

CREATE FUNCTION public.admin_adjust_balance(
    p_user_id uuid,
    p_amount_kopecks bigint,
    p_reason text,
    p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();
    v_actor_role text;
    v_target_role text;
    v_reason text := btrim(p_reason);
    v_before bigint;
    v_after bigint;
    v_transaction_id uuid;
    v_operation public.admin_balance_adjustments;
BEGIN
    SELECT role INTO v_actor_role
    FROM public.profiles
    WHERE id = v_actor
    FOR SHARE;

    IF v_actor_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'ACCESS_DENIED'
            USING ERRCODE = '42501';
    END IF;

    IF p_request_id IS NULL OR p_user_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_REQUEST';
    END IF;

    IF p_amount_kopecks IS NULL
       OR p_amount_kopecks = 0
       OR p_amount_kopecks NOT BETWEEN -1000000 AND 1000000
    THEN
        RAISE EXCEPTION 'INVALID_AMOUNT';
    END IF;

    IF v_reason IS NULL
       OR char_length(v_reason) NOT BETWEEN 1 AND 300
       OR v_reason !~ '[^[:space:]]'
    THEN
        RAISE EXCEPTION 'INVALID_REASON';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(p_request_id::text, 36100)
    );

    SELECT * INTO v_operation
    FROM public.admin_balance_adjustments
    WHERE request_id = p_request_id;

    IF FOUND THEN
        IF v_operation.actor_id IS DISTINCT FROM v_actor THEN
            RAISE EXCEPTION 'ACCESS_DENIED'
                USING ERRCODE = '42501';
        END IF;

        IF v_operation.user_id IS DISTINCT FROM p_user_id
           OR v_operation.amount_kopecks IS DISTINCT FROM p_amount_kopecks
           OR v_operation.reason IS DISTINCT FROM v_reason
        THEN
            RAISE EXCEPTION 'REQUEST_PAYLOAD_MISMATCH';
        END IF;

        RETURN to_jsonb(v_operation)
            || jsonb_build_object('success', true);
    END IF;

    SELECT role INTO v_target_role
    FROM public.profiles
    WHERE id = p_user_id
    FOR SHARE;

    IF v_target_role IS DISTINCT FROM 'user'
       OR p_user_id = v_actor
    THEN
        RAISE EXCEPTION 'TARGET_NOT_ALLOWED'
            USING ERRCODE = '42501';
    END IF;

    SELECT balance_kopecks INTO v_before
    FROM public.wallets
    WHERE user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'WALLET_NOT_FOUND';
    END IF;

    IF v_before::numeric + p_amount_kopecks < 0 THEN
        RAISE EXCEPTION 'INSUFFICIENT_FUNDS';
    END IF;

    IF v_before::numeric + p_amount_kopecks > 9007199254740991 THEN
        RAISE EXCEPTION 'BALANCE_LIMIT_EXCEEDED';
    END IF;

    v_after := v_before + p_amount_kopecks;

    UPDATE public.wallets
    SET balance_kopecks = v_after,
        updated_at = now()
    WHERE user_id = p_user_id;

    INSERT INTO public.wallet_transactions (
        user_id,
        amount_kopecks,
        operation_type,
        description
    )
    VALUES (
        p_user_id,
        p_amount_kopecks,
        CASE
            WHEN p_amount_kopecks > 0 THEN 'admin_credit'
            ELSE 'admin_debit'
        END,
        v_reason
    )
    RETURNING id INTO v_transaction_id;

    INSERT INTO public.admin_balance_adjustments (
        request_id,
        actor_id,
        user_id,
        amount_kopecks,
        reason,
        balance_before,
        balance_after,
        transaction_id
    )
    VALUES (
        p_request_id,
        v_actor,
        p_user_id,
        p_amount_kopecks,
        v_reason,
        v_before,
        v_after,
        v_transaction_id
    )
    RETURNING * INTO v_operation;

    RETURN to_jsonb(v_operation)
        || jsonb_build_object('success', true);
END;
$function$;

CREATE FUNCTION public.admin_get_balance_adjustment_status(
    p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();
    v_operation public.admin_balance_adjustments;
BEGIN
    IF v_actor IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_actor
          AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'ACCESS_DENIED'
            USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_operation
    FROM public.admin_balance_adjustments
    WHERE request_id = p_request_id
      AND actor_id = v_actor;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false);
    END IF;

    RETURN to_jsonb(v_operation)
        || jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION
public.admin_adjust_balance(uuid, bigint, text, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.admin_adjust_balance(uuid, bigint, text, uuid)
TO authenticated;

REVOKE ALL ON FUNCTION
public.admin_get_balance_adjustment_status(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.admin_get_balance_adjustment_status(uuid)
TO authenticated;

COMMIT;