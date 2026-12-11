-- Late Google responses must not import events or acknowledge an outbox after
-- a calendar switch, reconnection or disconnect. Lock the current connection
-- and perform each local write in that same transaction. No network I/O here.
CREATE FUNCTION public.aglabs_agenda_google_sync_current(
  p_account_id uuid,
  p_professional_id uuid,
  p_calendar_id text,
  p_refresh_token text,
  p_operation text,
  p_payload jsonb
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_row_id uuid;
  v_version timestamptz;
BEGIN
  PERFORM 1 FROM public.aglabs_agenda_google_connections c
   WHERE c.account_id = p_account_id AND c.professional_id = p_professional_id
     AND c.status = 'active' AND c.calendar_id = p_calendar_id
     AND c.refresh_token = p_refresh_token
   FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.aglabs_account_modules m
    WHERE m.account_id = p_account_id AND m.module_key = 'agenda') THEN
    RETURN false;
  END IF;

  CASE p_operation
  WHEN 'apply' THEN
    PERFORM public.aglabs_agenda_google_apply(
      p_account_id, p_professional_id, p_payload->>'event_id', p_payload->>'etag',
      (p_payload->>'crm_id')::uuid, p_payload->>'kind',
      (p_payload->>'starts_at')::timestamptz, (p_payload->>'ends_at')::timestamptz,
      p_payload->>'title', (p_payload->>'cancelled')::boolean
    );
  WHEN 'ack', 'retry' THEN
    v_row_id := (p_payload->>'id')::uuid;
    v_version := (p_payload->>'updated_at')::timestamptz;
    IF p_operation = 'ack' THEN
      -- Preserve the remote ID even if the CRM booking was edited during the
      -- request, but leave its newer outbox entry pending.
      IF (p_payload->>'has_event')::boolean THEN
        UPDATE public.aglabs_agenda_reservations
           SET google_event_id = p_payload->>'event_id', google_etag = p_payload->>'etag'
         WHERE account_id = p_account_id AND professional_id = p_professional_id AND id = v_row_id;
      END IF;
      UPDATE public.aglabs_agenda_reservations
         SET sync_state = 'synced', sync_attempts = 0, next_sync_at = NULL, sync_error = NULL,
             cancelled_at = CASE
               WHEN NOT (p_payload->>'has_event')::boolean
                    AND NOT (p_payload->>'was_cancelled')::boolean THEN now()
               ELSE cancelled_at END
       WHERE account_id = p_account_id AND professional_id = p_professional_id
         AND id = v_row_id AND updated_at = v_version;
    ELSE
      UPDATE public.aglabs_agenda_reservations
         SET sync_attempts = (p_payload->>'attempts')::integer,
             sync_state = p_payload->>'state',
             next_sync_at = (p_payload->>'next_sync_at')::timestamptz,
             sync_error = p_payload->>'error'
       WHERE account_id = p_account_id AND professional_id = p_professional_id
         AND id = v_row_id AND updated_at = v_version;
    END IF;
  WHEN 'finish' THEN
    IF p_payload->>'full_time_min' IS NOT NULL THEN
      UPDATE public.aglabs_agenda_reservations
         SET cancelled_at = now(), updated_at = now()
       WHERE account_id = p_account_id AND professional_id = p_professional_id
         AND source = 'google' AND cancelled_at IS NULL
         AND ends_at > (p_payload->>'full_time_min')::timestamptz
         AND google_event_id IS NOT NULL
         AND NOT (google_event_id = ANY(ARRAY(
           SELECT jsonb_array_elements_text(p_payload->'seen')
         )));
    END IF;
    UPDATE public.aglabs_agenda_google_connections
       SET sync_token = p_payload->>'sync_token', last_synced_at = now(), last_error = NULL
     WHERE account_id = p_account_id AND professional_id = p_professional_id;
  ELSE
    RAISE EXCEPTION 'Invalid Google sync operation' USING ERRCODE = '22023';
  END CASE;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.aglabs_agenda_google_sync_current(uuid, uuid, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.aglabs_agenda_google_sync_current(uuid, uuid, text, text, text, jsonb)
  TO service_role;
