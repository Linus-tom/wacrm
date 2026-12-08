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

-- Server-only. No public ingestion endpoint in this change. Validate the
-- conversation, its linked contact, the recipient and the entitlement in
-- one statement. Neither assigns the conversation nor sends a message.
CREATE FUNCTION public.aglabs_record_agent_handoff(
  p_account_id uuid,
  p_conversation_id uuid,
  p_recipient_user_id uuid,
  p_event_id uuid
) RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  INSERT INTO public.notifications (
    account_id, user_id, type, conversation_id, contact_id, title, handoff_event_id
  )
  SELECT c.account_id, p.user_id, 'agent_handoff_requested', c.id, ct.id,
         'The service agent called the team', p_event_id
  FROM public.conversations c
  JOIN public.contacts ct ON ct.id = c.contact_id AND ct.account_id = c.account_id
  JOIN public.profiles p ON p.user_id = p_recipient_user_id AND p.account_id = c.account_id
  JOIN public.aglabs_account_modules m ON m.account_id = c.account_id AND m.module_key = 'orders'
  WHERE c.id = p_conversation_id
    AND c.account_id = p_account_id
    AND p.account_role IN ('agent', 'admin', 'owner')
    AND p_event_id IS NOT NULL
  ON CONFLICT (account_id, handoff_event_id) WHERE handoff_event_id IS NOT NULL DO NOTHING
  RETURNING id;
$$;

REVOKE ALL ON FUNCTION public.aglabs_record_agent_handoff(uuid, uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.aglabs_record_agent_handoff(uuid, uuid, uuid, uuid)
  TO service_role;
