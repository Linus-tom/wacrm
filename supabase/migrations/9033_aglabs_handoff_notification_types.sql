-- AG LABS: one definition for the notification types after the attendant
-- (9030, 'ai_handoff') and Pedidos (9023, 'agent_handoff_requested') each
-- redefined the check without the other's type. 'ai_handoff' comes from the
-- managed agent in the CRM; 'agent_handoff_requested' from the Pedidos
-- connector, deduplicated by handoff_event_id.
ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_type_check,
  DROP CONSTRAINT IF EXISTS notifications_handoff_payload_check,
  ADD CONSTRAINT notifications_type_check
    CHECK (type IN ('conversation_assigned', 'ai_handoff', 'agent_handoff_requested')),
  ADD CONSTRAINT notifications_handoff_payload_check CHECK (
    (type = 'agent_handoff_requested' AND handoff_event_id IS NOT NULL AND conversation_id IS NOT NULL)
    OR (type IN ('conversation_assigned', 'ai_handoff') AND handoff_event_id IS NULL)
  );
