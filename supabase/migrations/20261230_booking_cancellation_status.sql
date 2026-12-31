BEGIN;

-- Только чтение подтверждённой отмены. Никаких списаний/возвратов.
CREATE OR REPLACE FUNCTION public.get_booking_cancellation_status(p_booking_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT pg_catalog.jsonb_build_object(
      'success', true,
      'booking_id', c.booking_id,
      'refund_kopecks', c.refund_kopecks,
      'refund_percent', c.refund_percent
    )
    FROM public.booking_cancellations AS c
    WHERE auth.uid() IS NOT NULL
      AND c.booking_id = p_booking_id
      AND (c.user_id = auth.uid() OR c.cancelled_by = auth.uid())
    LIMIT 1),
    pg_catalog.jsonb_build_object('success', false)
  );
$$;

REVOKE ALL ON FUNCTION public.get_booking_cancellation_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_booking_cancellation_status(uuid) TO authenticated;

COMMIT;
