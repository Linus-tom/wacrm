-- One notification per externally identified request and account. A retry
-- must reuse its original ID, even if the intended recipient has changed.
ALTER TABLE public.notifications
  ADD COLUMN handoff_event_id uuid,
  DROP CONSTRAINT notifications_type_check,
  ADD CONSTRAINT notifications_type_check
    CHECK (type IN ('conversation_assigned', 'agent_handoff_requested')),
  ADD CONSTRAINT notifications_handoff_payload_check CHECK (
    (type = 'agent_handoff_requested' AND handoff_event_id IS NOT NULL AND conversation_id IS NOT NULL)
    OR (type = 'conversation_assigned' AND handoff_event_id IS NULL)
  );

CREATE UNIQUE INDEX notifications_handoff_event_idx
  ON public.notifications (account_id, handoff_event_id)
  WHERE handoff_event_id IS NOT NULL;

GRANT SELECT ON TABLE public.notifications TO authenticated;

-- Preserve the existing per-recipient policies, and additionally hide handoffs
-- after the recipient loses the account, operator role or module grant.
CREATE POLICY notifications_handoff_module ON public.notifications
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (type <> 'agent_handoff_requested' OR EXISTS (
    SELECT 1 FROM public.aglabs_account_modules m
    WHERE m.account_id = notifications.account_id AND m.module_key = 'orders'
  ));

-- Explicit column grants make this work independently of legacy default grants.
GRANT SELECT (id, account_id, contact_id) ON public.conversations TO service_role;
GRANT SELECT (id, account_id) ON public.contacts TO service_role;
GRANT SELECT (user_id, account_id, account_role) ON public.profiles TO service_role;
GRANT SELECT (id, account_id, handoff_event_id) ON public.notifications TO service_role;
GRANT INSERT (account_id, user_id, type, conversation_id, contact_id, title, handoff_event_id)
  ON public.notifications TO service_role;
