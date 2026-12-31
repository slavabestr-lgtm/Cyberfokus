CREATE OR REPLACE FUNCTION public.cancel_paid_booking(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
v_actor uuid;
v_role text;
v_b public.bookings;
v_paid bigint;
v_refund bigint;
v_percent integer;
v_count bigint;
v_start timestamp;
BEGIN

v_actor := auth.uid();

IF v_actor IS NULL THEN
RAISE EXCEPTION 'AUTH_REQUIRED';
END IF;

SELECT role INTO v_role
FROM public.profiles
WHERE id = v_actor
FOR SHARE;

IF v_role IS NULL OR v_role NOT IN ('user','admin') THEN
RAISE EXCEPTION 'ACCESS_DENIED';
END IF;

SELECT * INTO v_b
FROM public.bookings
WHERE id = p_booking_id
AND (user_id = v_actor OR v_role = 'admin')
FOR UPDATE;

IF NOT FOUND THEN
RAISE EXCEPTION 'BOOKING_NOT_AVAILABLE';
END IF;

IF EXISTS (
SELECT 1 FROM public.booking_cancellations
WHERE booking_id = p_booking_id
) THEN
RAISE EXCEPTION 'ALREADY_CANCELLED';
END IF;

-- Запрещаем отмену завершённых бронирований
IF upper(v_b.occupied_period) IS NULL
   OR upper(v_b.occupied_period) <=
      (clock_timestamp() AT TIME ZONE 'Asia/Yekaterinburg')
THEN
    RAISE EXCEPTION 'BOOKING_ALREADY_COMPLETED';
END IF;

IF v_role = 'admin' THEN
v_percent := 100;
ELSE
v_percent := 75;

v_start := v_b.booking_date::date
+ v_b.booking_time::time;

IF v_start < (
clock_timestamp() AT TIME ZONE 'Asia/Yekaterinburg'
) + INTERVAL '1 hour' THEN
RAISE EXCEPTION 'CANCELLATION_TOO_LATE';
END IF;
END IF;

SELECT COUNT(*), -SUM(amount_kopecks)
INTO v_count, v_paid
FROM public.wallet_transactions
WHERE user_id = v_b.user_id
AND operation_type = 'booking_payment'
AND description =
'Оплата бронирования: ' || p_booking_id::text;

IF v_count <> 1 OR v_paid IS NULL OR v_paid <= 0 THEN
RAISE EXCEPTION 'PAYMENT_INVALID';
END IF;

IF EXISTS (
SELECT 1 FROM public.wallet_transactions
WHERE user_id = v_b.user_id
AND operation_type = 'refund'
AND description LIKE '%' || p_booking_id::text || '%'
) THEN
RAISE EXCEPTION 'ALREADY_REFUNDED';
END IF;

v_refund := floor(v_paid::numeric * v_percent / 100)::bigint;

INSERT INTO public.booking_cancellations (
booking_id, user_id, cancelled_by,
cancelled_by_role, paid_kopecks,
refund_kopecks, refund_percent, booking_data
)
VALUES (
p_booking_id, v_b.user_id, v_actor,
v_role, v_paid, v_refund,
v_percent, to_jsonb(v_b)
);

UPDATE public.wallets
SET balance_kopecks = balance_kopecks + v_refund,
updated_at = now()
WHERE user_id = v_b.user_id;

IF NOT FOUND THEN
RAISE EXCEPTION 'WALLET_NOT_FOUND';
END IF;

INSERT INTO public.wallet_transactions (
user_id, amount_kopecks,
operation_type, description
)
VALUES (
v_b.user_id, v_refund, 'refund',
'Возврат за бронирование: ' || p_booking_id::text
);

DELETE FROM public.bookings
WHERE id = p_booking_id;

IF NOT FOUND THEN
RAISE EXCEPTION 'CANCELLATION_FAILED';
END IF;

RETURN jsonb_build_object(
'success', true,
'booking_id', p_booking_id,
'refund_kopecks', v_refund,
'refund_percent', v_percent
);

END;
$function$;