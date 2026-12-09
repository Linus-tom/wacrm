-- Additive, disabled by default. This CRM projection is not the order source
-- of truth. An internal importer resolves the account/conversation before calling.
-- The composite FKs also protect against mismatched links outside the importer.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.conversations ADD CONSTRAINT conversations_account_id_id_key UNIQUE (account_id, id);

CREATE TABLE public.aglabs_order_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  reference text NOT NULL CHECK (reference ~ '^[A-Z0-9][A-Z0-9_-]{2,63}$'),
  source_revision bigint NOT NULL CHECK (source_revision BETWEEN 1 AND 9007199254740991),
  conversation_id uuid,
  status text NOT NULL CHECK (status IN (
    'recebido', 'pagamento_pendente', 'confirmado', 'em_producao', 'pronto',
    'saiu_para_entrega', 'concluido', 'cancelado'
  )),
  customer_name text CHECK (char_length(customer_name) BETWEEN 1 AND 120),
  summary text CHECK (char_length(summary) BETWEEN 1 AND 500),
  fulfillment text CHECK (fulfillment IN ('delivery', 'pickup')),
  amount_cents integer CHECK (amount_cents >= 0),
  currency text CHECK (currency = 'BRL'),
  agent_closed boolean NOT NULL,
  placed_at timestamptz NOT NULL CHECK (isfinite(placed_at)),
  finalized_at timestamptz,
  source_updated_at timestamptz NOT NULL CHECK (isfinite(source_updated_at) AND source_updated_at >= placed_at),
  CHECK ((amount_cents IS NULL) = (currency IS NULL)),
  CHECK ((status IN ('concluido', 'cancelado')) = (finalized_at IS NOT NULL)),
  CHECK (finalized_at IS NULL OR (finalized_at >= placed_at AND finalized_at <= source_updated_at)),
  CONSTRAINT aglabs_order_reference_key UNIQUE (account_id, reference),
  CONSTRAINT aglabs_orders_conversation_fk FOREIGN KEY (account_id, conversation_id)
    REFERENCES public.conversations(account_id, id) ON DELETE SET NULL (conversation_id)
);

CREATE INDEX aglabs_orders_queue_idx
  ON public.aglabs_order_snapshots (account_id, placed_at DESC, id DESC);
CREATE INDEX aglabs_orders_history_idx
  ON public.aglabs_order_snapshots (account_id, finalized_at DESC, id DESC)
  WHERE status IN ('concluido', 'cancelado');
CREATE INDEX aglabs_orders_conversation_idx
  ON public.aglabs_order_snapshots (account_id, conversation_id)
  WHERE conversation_id IS NOT NULL;

CREATE TABLE public.aglabs_order_handoffs (
  account_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  request_id uuid NOT NULL,
  source_revision bigint NOT NULL CHECK (source_revision BETWEEN 1 AND 9007199254740991),
  state text NOT NULL CHECK (state IN ('called', 'claimed', 'closed')),
  source_updated_at timestamptz NOT NULL CHECK (isfinite(source_updated_at)),
  PRIMARY KEY (account_id, conversation_id),
  CONSTRAINT aglabs_order_handoffs_request_key UNIQUE (account_id, request_id),
  CONSTRAINT aglabs_order_handoffs_conversation_fk FOREIGN KEY (account_id, conversation_id)
    REFERENCES public.conversations(account_id, id) ON DELETE CASCADE
);

CREATE INDEX aglabs_handoffs_open_idx
  ON public.aglabs_order_handoffs (account_id, source_updated_at DESC, conversation_id)
  WHERE state IN ('called', 'claimed');

ALTER TABLE public.aglabs_order_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aglabs_order_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.aglabs_order_snapshots, public.aglabs_order_handoffs
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.aglabs_order_snapshots, public.aglabs_order_handoffs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.aglabs_order_snapshots, public.aglabs_order_handoffs TO service_role;

-- Membership and minimum role are enforced by the grants table's own RLS.
CREATE POLICY orders_read_with_grant ON public.aglabs_order_snapshots FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.aglabs_account_modules m
    WHERE m.account_id = aglabs_order_snapshots.account_id AND m.module_key = 'orders'));
CREATE POLICY handoffs_read_with_grant ON public.aglabs_order_handoffs FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.aglabs_account_modules m
    WHERE m.account_id = aglabs_order_handoffs.account_id AND m.module_key = 'orders'));

CREATE FUNCTION public.aglabs_apply_order_snapshot(
  p_account_id uuid, p_reference text, p_source_revision bigint, p_conversation_id uuid,
  p_status text, p_customer_name text, p_summary text, p_fulfillment text,
  p_amount_cents integer, p_currency text, p_agent_closed boolean,
  p_placed_at timestamptz, p_source_updated_at timestamptz, p_finalized_at timestamptz DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.aglabs_account_modules
    WHERE account_id = p_account_id AND module_key = 'orders') THEN
    RAISE EXCEPTION 'Orders module unavailable' USING ERRCODE = '42501';
  END IF;
  IF p_conversation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.conversations c
    JOIN public.contacts ct ON ct.id = c.contact_id AND ct.account_id = c.account_id
    WHERE c.account_id = p_account_id AND c.id = p_conversation_id
  ) THEN
    RAISE EXCEPTION 'Conversation unavailable for this account' USING ERRCODE = '23503';
  END IF;
  IF p_source_updated_at > statement_timestamp() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Order source timestamp is in the future' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.aglabs_order_snapshots AS old (
    account_id, reference, source_revision, conversation_id, status, customer_name,
    summary, fulfillment, amount_cents, currency, agent_closed, placed_at, source_updated_at, finalized_at
  ) VALUES (
    p_account_id, p_reference, p_source_revision, p_conversation_id, p_status, p_customer_name,
    p_summary, p_fulfillment, p_amount_cents, p_currency, p_agent_closed, p_placed_at, p_source_updated_at, p_finalized_at
  )
  ON CONFLICT (account_id, reference) DO UPDATE SET
    source_revision = EXCLUDED.source_revision,
    conversation_id = EXCLUDED.conversation_id,
    status = EXCLUDED.status,
    customer_name = EXCLUDED.customer_name,
    summary = EXCLUDED.summary,
    fulfillment = EXCLUDED.fulfillment,
    amount_cents = EXCLUDED.amount_cents,
    currency = EXCLUDED.currency,
    agent_closed = EXCLUDED.agent_closed,
    finalized_at = EXCLUDED.finalized_at,
    source_updated_at = GREATEST(old.source_updated_at, EXCLUDED.source_updated_at)
  WHERE old.source_revision < EXCLUDED.source_revision;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.aglabs_apply_order_handoff(
  p_account_id uuid, p_conversation_id uuid, p_request_id uuid, p_source_revision bigint,
  p_state text, p_source_updated_at timestamptz, p_recipient_user_id uuid DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.aglabs_account_modules
    WHERE account_id = p_account_id AND module_key = 'orders') THEN
    RAISE EXCEPTION 'Orders module unavailable' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversations c
    JOIN public.contacts ct ON ct.id = c.contact_id AND ct.account_id = c.account_id
    WHERE c.account_id = p_account_id AND c.id = p_conversation_id
  ) THEN
    RAISE EXCEPTION 'Conversation unavailable for this account' USING ERRCODE = '23503';
  END IF;
  IF p_source_updated_at > statement_timestamp() + interval '5 minutes'
    OR (p_recipient_user_id IS NULL) = (p_state = 'called') THEN
    RAISE EXCEPTION 'Invalid handoff timestamp or recipient' USING ERRCODE = '22023';
  END IF;

  -- The upsert arbitrates the conversation primary key, not the additional
  -- unique request key. Serialize retries of the same request before the
  -- insert; otherwise simultaneous first deliveries can raise 23505.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    p_account_id::text || '/' || p_request_id::text, 9025
  ));

  INSERT INTO public.aglabs_order_handoffs AS old (
    account_id, conversation_id, request_id, source_revision, state, source_updated_at
  ) VALUES (
    p_account_id, p_conversation_id, p_request_id, p_source_revision, p_state, p_source_updated_at
  )
  ON CONFLICT (account_id, conversation_id) DO UPDATE SET
    request_id = EXCLUDED.request_id,
    source_revision = EXCLUDED.source_revision,
    state = EXCLUDED.state,
    source_updated_at = GREATEST(old.source_updated_at, EXCLUDED.source_updated_at)
  WHERE old.source_revision < EXCLUDED.source_revision AND (
    (old.request_id <> EXCLUDED.request_id AND NOT EXISTS (
      SELECT 1 FROM public.notifications
      WHERE account_id = p_account_id AND handoff_event_id = p_request_id
    )) OR (old.request_id = EXCLUDED.request_id AND (old.state = EXCLUDED.state
    OR (old.state = 'called' AND EXCLUDED.state IN ('claimed', 'closed'))
    OR (old.state = 'claimed' AND EXCLUDED.state = 'closed')))
  );
  IF NOT FOUND THEN RETURN false; END IF;

  IF p_state = 'called' THEN
    -- Same transaction: do not leave a yellow sticker without an eligible
    -- recipient. Replays may find the published ID; changing recipient does
    -- not create another notice. IDs are never reused by the trusted source.
    INSERT INTO public.notifications (
      account_id, user_id, type, conversation_id, contact_id, title, handoff_event_id
    )
    SELECT c.account_id, p.user_id, 'agent_handoff_requested', c.id, c.contact_id,
           'The service agent called the team', p_request_id
    FROM public.conversations c
    JOIN public.contacts ct ON ct.id = c.contact_id AND ct.account_id = c.account_id
    JOIN public.profiles p ON p.user_id = p_recipient_user_id AND p.account_id = c.account_id
    JOIN public.aglabs_account_modules m ON m.account_id = c.account_id AND m.module_key = 'orders'
    WHERE c.account_id = p_account_id AND c.id = p_conversation_id
      AND p.account_role IN ('agent', 'admin', 'owner')
    ON CONFLICT (account_id, handoff_event_id) WHERE handoff_event_id IS NOT NULL DO NOTHING;
    IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.notifications
        WHERE account_id = p_account_id AND handoff_event_id = p_request_id
          AND conversation_id = p_conversation_id) THEN
      RAISE EXCEPTION 'Handoff recipient unavailable' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN true;
END;
$$;

GRANT SELECT (conversation_id) ON public.notifications TO service_role;
REVOKE ALL ON FUNCTION public.aglabs_apply_order_snapshot(uuid,text,bigint,uuid,text,text,text,text,integer,text,boolean,timestamptz,timestamptz,timestamptz),
  public.aglabs_apply_order_handoff(uuid,uuid,uuid,bigint,text,timestamptz,uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.aglabs_apply_order_snapshot(uuid,text,bigint,uuid,text,text,text,text,integer,text,boolean,timestamptz,timestamptz,timestamptz),
  public.aglabs_apply_order_handoff(uuid,uuid,uuid,bigint,text,timestamptz,uuid)
  TO service_role;
