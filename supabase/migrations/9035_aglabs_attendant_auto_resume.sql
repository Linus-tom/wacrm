-- AG LABS: agente gerenciado (Bia, Jasmim…) volta sozinho quando a equipe
-- some, e a equipe é lembrada de uma transferência sem resposta.
--
-- Depois de uma transferência (ou de "Assumir"), a conversa fica pausada para
-- o agente até alguém clicar em "Retomar IA" (upstream). Na prática a equipe
-- esquece de retomar, ou nem responde ao cliente. Agora:
--   - conversations.aglabs_ai_paused_at guarda quando a IA foi pausada ali;
--   - se o cliente escreve e ninguém da equipe mandou mensagem na conversa nos
--     últimos auto_resume_minutes (padrão 60, 0 desliga), o agente retoma
--     (src/aglabs/attendant/auto-resume.ts);
--   - se o cliente ficou sem resposta handoff_reminder_minutes depois da
--     transferência (padrão 15, 0 desliga), a equipe recebe um lembrete, uma
--     vez (/api/aglabs/attendant/cron).
-- Contas sem agente gerenciado seguem como no upstream: as colunas só são
-- lidas pelo código do agente gerenciado.

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS aglabs_ai_paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS aglabs_handoff_reminded_at timestamptz;

ALTER TABLE public.aglabs_attendants
  ADD COLUMN IF NOT EXISTS auto_resume_minutes integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS handoff_reminder_minutes integer NOT NULL DEFAULT 15;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aglabs_attendants_auto_resume_minutes_check') THEN
    ALTER TABLE public.aglabs_attendants
      ADD CONSTRAINT aglabs_attendants_auto_resume_minutes_check
      CHECK (auto_resume_minutes = 0 OR auto_resume_minutes BETWEEN 15 AND 1440);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aglabs_attendants_handoff_reminder_minutes_check') THEN
    ALTER TABLE public.aglabs_attendants
      ADD CONSTRAINT aglabs_attendants_handoff_reminder_minutes_check
      CHECK (handoff_reminder_minutes = 0 OR handoff_reminder_minutes BETWEEN 5 AND 240);
  END IF;
END $$;

-- Marca o momento da pausa. Dispara em todo UPDATE (não só "OF
-- ai_autoreply_disabled") porque o gatilho de 9034 despausa ao encerrar a
-- conversa por dentro de um UPDATE de status; os gatilhos BEFORE rodam em
-- ordem alfabética, então este vê o NEW já alterado por aquele.
CREATE OR REPLACE FUNCTION public.aglabs_track_ai_pause()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.ai_autoreply_disabled THEN
      NEW.aglabs_ai_paused_at := now();
    END IF;
  ELSIF NEW.ai_autoreply_disabled IS DISTINCT FROM OLD.ai_autoreply_disabled THEN
    NEW.aglabs_ai_paused_at := CASE WHEN NEW.ai_autoreply_disabled THEN now() END;
    NEW.aglabs_handoff_reminded_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.aglabs_track_ai_pause() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS aglabs_track_ai_pause ON public.conversations;
CREATE TRIGGER aglabs_track_ai_pause
  BEFORE INSERT OR UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.aglabs_track_ai_pause();

-- Conversas já pausadas contam a partir de agora (nada volta de repente).
UPDATE public.conversations
   SET aglabs_ai_paused_at = now()
 WHERE ai_autoreply_disabled AND aglabs_ai_paused_at IS NULL;

-- O lembrete procura pausas recentes; só as conversas pausadas entram.
CREATE INDEX IF NOT EXISTS conversations_aglabs_ai_paused_at_idx
  ON public.conversations (aglabs_ai_paused_at)
  WHERE ai_autoreply_disabled AND aglabs_handoff_reminded_at IS NULL;
