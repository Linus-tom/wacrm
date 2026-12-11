-- Agenda: agendamentos editáveis no CRM e sincronização bidirecional com o
-- Google Agenda. Tudo continua restrito ao servidor (service_role); sessões do
-- navegador não leem estas tabelas. Empresa e profissional são impostas por
-- chaves compostas e pela camada de aplicação.

-- 1. Reservas: dados do atendimento, origem e estado da sincronização -----------
ALTER TABLE public.aglabs_agenda_reservations
  -- 'block' = evento de dia inteiro vindo do Google: ocupa o dia, não é atendimento.
  ADD COLUMN kind text NOT NULL DEFAULT 'booking'
    CONSTRAINT aglabs_agenda_reservation_kind CHECK (kind IN ('booking', 'block')),
  ADD COLUMN source text NOT NULL DEFAULT 'crm'
    CONSTRAINT aglabs_agenda_reservation_source CHECK (source IN ('crm', 'google')),
  ADD COLUMN contact_id uuid,
  ADD COLUMN title text
    CONSTRAINT aglabs_agenda_reservation_title CHECK (title IS NULL OR length(title) <= 200),
  ADD COLUMN note text
    CONSTRAINT aglabs_agenda_reservation_note CHECK (note IS NULL OR length(note) <= 2000),
  -- Sobreposição criada fora do CRM (no Google): mantida e sinalizada, nunca descartada.
  ADD COLUMN conflict boolean NOT NULL DEFAULT false,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN google_event_id text
    CONSTRAINT aglabs_agenda_reservation_event CHECK (
      google_event_id IS NULL OR length(google_event_id) BETWEEN 1 AND 1024),
  ADD COLUMN google_etag text
    CONSTRAINT aglabs_agenda_reservation_etag CHECK (google_etag IS NULL OR length(google_etag) <= 256),
  -- local: sem Google; pending: alteração do CRM aguardando envio; synced; error.
  ADD COLUMN sync_state text NOT NULL DEFAULT 'local'
    CONSTRAINT aglabs_agenda_reservation_sync CHECK (sync_state IN ('local', 'pending', 'synced', 'error')),
  ADD COLUMN sync_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN next_sync_at timestamptz,
  ADD COLUMN sync_error text
    CONSTRAINT aglabs_agenda_reservation_sync_error CHECK (sync_error IS NULL OR length(sync_error) <= 300),
  ADD CONSTRAINT aglabs_agenda_google_rows CHECK (source = 'crm' OR google_event_id IS NOT NULL),
  ADD CONSTRAINT aglabs_agenda_blocks_from_google CHECK (kind = 'booking' OR source = 'google');

-- Contato da mesma empresa (contatos apagados soltam o vínculo).
CREATE UNIQUE INDEX IF NOT EXISTS aglabs_contacts_account_id_key
  ON public.contacts (account_id, id);
ALTER TABLE public.aglabs_agenda_reservations
  ADD CONSTRAINT aglabs_agenda_reservation_contact_fk
    FOREIGN KEY (account_id, contact_id) REFERENCES public.contacts (account_id, id)
    ON DELETE SET NULL (contact_id);

-- Bloqueios de dia inteiro e conflitos importados ficam fora da exclusão; o
-- serviço continua tratando-os como ocupados.
ALTER TABLE public.aglabs_agenda_reservations DROP CONSTRAINT aglabs_agenda_no_overlap;
ALTER TABLE public.aglabs_agenda_reservations
  ADD CONSTRAINT aglabs_agenda_no_overlap EXCLUDE USING gist (
    account_id WITH =,
    professional_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (cancelled_at IS NULL AND kind = 'booking' AND NOT conflict);

CREATE UNIQUE INDEX aglabs_agenda_google_event_unique
  ON public.aglabs_agenda_reservations (account_id, professional_id, google_event_id)
  WHERE google_event_id IS NOT NULL;
CREATE INDEX idx_aglabs_agenda_sync_due
  ON public.aglabs_agenda_reservations (next_sync_at)
  WHERE sync_state = 'pending';

GRANT INSERT (kind, source, contact_id, title, note, conflict, google_event_id,
  google_etag, sync_state, next_sync_at)
  ON public.aglabs_agenda_reservations TO service_role;
GRANT UPDATE (starts_at, ends_at, cancelled_at, kind, contact_id, title, note,
  conflict, updated_at, google_event_id, google_etag, sync_state, sync_attempts,
  next_sync_at, sync_error)
  ON public.aglabs_agenda_reservations TO service_role;
GRANT DELETE ON public.aglabs_agenda_reservations TO service_role;

-- 2. Conexão Google por profissional. Tokens cifrados pela aplicação (AES-GCM). --
CREATE TABLE public.aglabs_agenda_google_connections (
  account_id uuid NOT NULL,
  professional_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'calendar_required'
    CONSTRAINT aglabs_agenda_google_status CHECK (
      status IN ('calendar_required', 'active', 'reconnect_required')),
  google_account text CHECK (google_account IS NULL OR length(google_account) <= 320),
  calendar_id text CHECK (calendar_id IS NULL OR length(calendar_id) <= 1024),
  calendar_summary text CHECK (calendar_summary IS NULL OR length(calendar_summary) <= 200),
  refresh_token text NOT NULL,
  access_token text,
  access_token_expires_at timestamptz,
  sync_token text,
  last_synced_at timestamptz,
  last_error text CHECK (last_error IS NULL OR length(last_error) <= 300),
  connected_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, professional_id),
  FOREIGN KEY (account_id, professional_id)
    REFERENCES public.aglabs_agenda_professionals (account_id, id) ON DELETE CASCADE,
  CHECK (status <> 'active' OR calendar_id IS NOT NULL)
);

ALTER TABLE public.aglabs_agenda_google_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aglabs_agenda_google_connections
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.aglabs_agenda_google_connections TO service_role;

-- 3. Agendamento pelo CRM: mesma semântica idempotente de reserve_internal, mais
--    os dados do atendimento e o envio ao Google quando a agenda estiver ligada.
CREATE FUNCTION public.aglabs_agenda_book_internal(
  p_account_id uuid,
  p_professional_id uuid,
  p_request_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_contact_id uuid,
  p_title text,
  p_note text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_result jsonb;
  v_linked boolean;
BEGIN
  v_result := public.aglabs_agenda_reserve_internal(
    p_account_id, p_professional_id, p_request_id, p_starts_at, p_ends_at);
  IF v_result->>'status' <> 'reserved' THEN
    RETURN v_result;
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.aglabs_agenda_google_connections c
     WHERE c.account_id = p_account_id AND c.professional_id = p_professional_id
       AND c.status = 'active'
  ) INTO v_linked;
  -- Uma reapresentação da mesma chave não sobrescreve edições posteriores.
  UPDATE public.aglabs_agenda_reservations
     SET contact_id = p_contact_id, title = p_title, note = p_note,
         sync_state = CASE WHEN v_linked THEN 'pending' ELSE 'local' END,
         next_sync_at = CASE WHEN v_linked THEN now() END,
         updated_at = now()
   WHERE id = (v_result->>'id')::uuid AND created_at = now();
  RETURN v_result;
END;
$$;

-- 4. Remarcar, editar ou cancelar pelo CRM. Remarcar para cima de outro
--    agendamento é recusado; um conflito importado é resolvido ao remarcar.
CREATE FUNCTION public.aglabs_agenda_update_internal(
  p_account_id uuid,
  p_reservation uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_contact_id uuid,
  p_title text,
  p_note text,
  p_cancel boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  r public.aglabs_agenda_reservations%ROWTYPE;
  v_linked boolean;
BEGIN
  SELECT * INTO r FROM public.aglabs_agenda_reservations
   WHERE id = p_reservation AND account_id = p_account_id FOR UPDATE;
  IF NOT FOUND OR r.kind <> 'booking' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;
  IF r.cancelled_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'cancelled', 'id', r.id);
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.aglabs_agenda_google_connections c
     WHERE c.account_id = r.account_id AND c.professional_id = r.professional_id
       AND c.status IN ('active', 'reconnect_required')
  ) INTO v_linked;
  IF p_cancel THEN
    UPDATE public.aglabs_agenda_reservations
       SET cancelled_at = now(), updated_at = now(),
           sync_state = CASE WHEN v_linked AND google_event_id IS NOT NULL THEN 'pending' ELSE 'local' END,
           next_sync_at = CASE WHEN v_linked AND google_event_id IS NOT NULL THEN now() END,
           sync_attempts = 0, sync_error = NULL
     WHERE id = r.id;
    RETURN jsonb_build_object('status', 'cancelled', 'id', r.id);
  END IF;
  IF p_starts_at IS NULL OR p_ends_at IS NULL OR NOT isfinite(p_starts_at)
     OR NOT isfinite(p_ends_at) OR p_starts_at >= p_ends_at THEN
    RETURN jsonb_build_object('status', 'invalid_interval_or_identity');
  END IF;
  BEGIN
    UPDATE public.aglabs_agenda_reservations
       SET starts_at = p_starts_at, ends_at = p_ends_at, conflict = false,
           contact_id = p_contact_id, title = p_title, note = p_note,
           updated_at = now(),
           sync_state = CASE WHEN v_linked THEN 'pending' ELSE 'local' END,
           next_sync_at = CASE WHEN v_linked THEN now() END,
           sync_attempts = 0, sync_error = NULL
     WHERE id = r.id;
  EXCEPTION WHEN exclusion_violation THEN
    RETURN jsonb_build_object('status', 'slot_unavailable');
  END;
  RETURN jsonb_build_object('status', 'updated', 'id', r.id);
END;
$$;

-- 5. Aplicar um evento lido do Google. Ecos (mesmo etag) são ignorados; uma
--    alteração do CRM ainda não enviada prevalece e será enviada em seguida.
CREATE FUNCTION public.aglabs_agenda_google_apply(
  p_account_id uuid,
  p_professional_id uuid,
  p_event_id text,
  p_etag text,
  p_crm_id uuid,
  p_kind text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_title text,
  p_cancelled boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  r public.aglabs_agenda_reservations%ROWTYPE;
  v_conflict boolean := false;
BEGIN
  IF p_event_id IS NULL OR length(p_event_id) = 0 THEN
    RAISE EXCEPTION 'missing event id' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO r FROM public.aglabs_agenda_reservations
   WHERE account_id = p_account_id AND professional_id = p_professional_id
     AND google_event_id = p_event_id
   FOR UPDATE;
  IF NOT FOUND AND p_crm_id IS NOT NULL THEN
    SELECT * INTO r FROM public.aglabs_agenda_reservations
     WHERE id = p_crm_id AND account_id = p_account_id
       AND professional_id = p_professional_id
     FOR UPDATE;
  END IF;

  IF r.id IS NOT NULL AND p_etag IS NOT NULL AND r.google_etag = p_etag THEN
    RETURN 'echo';
  END IF;
  IF r.id IS NOT NULL AND r.sync_state = 'pending' THEN
    RETURN 'local_pending';
  END IF;

  IF p_cancelled THEN
    IF r.id IS NULL OR r.cancelled_at IS NOT NULL THEN
      RETURN 'ignored';
    END IF;
    UPDATE public.aglabs_agenda_reservations
       SET cancelled_at = now(), google_etag = p_etag, sync_state = 'synced',
           sync_error = NULL, updated_at = now()
     WHERE id = r.id;
    RETURN 'cancelled';
  END IF;

  IF p_kind NOT IN ('booking', 'block') OR p_starts_at IS NULL OR p_ends_at IS NULL
     OR NOT isfinite(p_starts_at) OR NOT isfinite(p_ends_at) OR p_starts_at >= p_ends_at THEN
    RAISE EXCEPTION 'invalid event interval' USING ERRCODE = '22023';
  END IF;
  -- Um agendamento do CRM transformado em dia inteiro no Google continua agendamento.
  IF r.id IS NOT NULL AND r.source = 'crm' THEN
    p_kind := 'booking';
  END IF;

  FOR attempt IN 1..2 LOOP
    BEGIN
      IF r.id IS NULL THEN
        INSERT INTO public.aglabs_agenda_reservations (
          account_id, professional_id, request_id, starts_at, ends_at, kind, source,
          title, conflict, google_event_id, google_etag, sync_state
        ) VALUES (
          p_account_id, p_professional_id, gen_random_uuid(), p_starts_at, p_ends_at,
          p_kind, 'google', left(p_title, 200), v_conflict, p_event_id, p_etag, 'synced'
        );
        RETURN CASE WHEN v_conflict THEN 'conflict' ELSE 'created' END;
      END IF;
      UPDATE public.aglabs_agenda_reservations
         SET starts_at = p_starts_at, ends_at = p_ends_at, kind = p_kind,
             cancelled_at = NULL, conflict = v_conflict,
             title = CASE WHEN source = 'google' THEN left(p_title, 200) ELSE title END,
             google_event_id = p_event_id, google_etag = p_etag,
             sync_state = 'synced', sync_error = NULL, sync_attempts = 0,
             next_sync_at = NULL, updated_at = now()
       WHERE id = r.id;
      RETURN CASE WHEN v_conflict THEN 'conflict' ELSE 'updated' END;
    EXCEPTION WHEN exclusion_violation THEN
      IF v_conflict THEN RAISE; END IF;
      v_conflict := true;
    END;
  END LOOP;
  RAISE EXCEPTION 'unreachable';
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.aglabs_agenda_book_internal(uuid, uuid, uuid, timestamptz, timestamptz, uuid, text, text)',
    'public.aglabs_agenda_update_internal(uuid, uuid, timestamptz, timestamptz, uuid, text, text, boolean)',
    'public.aglabs_agenda_google_apply(uuid, uuid, text, text, uuid, text, timestamptz, timestamptz, text, boolean)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END;
$$;
