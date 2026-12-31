BEGIN;

ALTER TABLE public.wallet_transactions
DROP CONSTRAINT wallet_transactions_operation_type_check;

ALTER TABLE public.wallet_transactions
ADD CONSTRAINT wallet_transactions_operation_type_check
CHECK (operation_type IN (
    'test_credit',
    'deposit',
    'booking_payment',
    'refund',
    'admin_credit',
    'admin_debit'
));

CREATE TABLE public.admin_balance_adjustments (
    request_id uuid PRIMARY KEY,
    actor_id uuid NOT NULL REFERENCES public.profiles(id),
    user_id uuid NOT NULL REFERENCES public.wallets(user_id),

    amount_kopecks bigint NOT NULL CHECK (
        amount_kopecks BETWEEN -1000000 AND 1000000
        AND amount_kopecks <> 0
    ),

    reason text NOT NULL CHECK (
        char_length(reason) BETWEEN 1 AND 300
        AND reason ~ '[^[:space:]]'
    ),

    balance_before bigint NOT NULL CHECK (balance_before >= 0),
    balance_after bigint NOT NULL CHECK (balance_after >= 0),

    transaction_id uuid NOT NULL UNIQUE
        REFERENCES public.wallet_transactions(id),

    created_at timestamptz NOT NULL DEFAULT now(),

    CHECK (actor_id <> user_id),
    CHECK (balance_after - balance_before = amount_kopecks)
);

ALTER TABLE public.admin_balance_adjustments
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_balance_adjustments
FROM PUBLIC, anon, authenticated;

COMMIT;
