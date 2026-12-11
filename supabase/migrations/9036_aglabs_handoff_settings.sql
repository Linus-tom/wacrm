-- AG LABS: Transferências passam a ser da empresa e valem para qualquer IA
-- que atende (atendente nativo ou agente gerenciado, como Bia e Jasmim).
--
-- 9035 guardou a retomada automática e o lembrete em aglabs_attendants, ou
-- seja, só para agente gerenciado: trocar de agente, ou voltar ao atendimento
-- nativo, perdia a configuração, e o atendimento nativo ficava sem as duas
-- proteções. Agora:
--   - aglabs_assistant.handoff_auto_resume_minutes (padrão 60, 0 desliga) e
--     handoff_reminder_minutes (padrão 15, 0 desliga), uma linha por empresa,
--     com as políticas de 9003 (membros leem, administradores mudam);
--   - os valores de aglabs_attendants são copiados e as colunas de lá saem;
--   - encerrar a conversa devolve o atendimento à IA em qualquer empresa
--     (9034 valia só com agente gerenciado). Quem está como responsável
--     continua: com responsável humano, a IA não responde.
-- Código: src/aglabs/attendant/handoff-settings.ts e auto-resume.ts.

ALTER TABLE public.aglabs_assistant
  ADD COLUMN IF NOT EXISTS handoff_auto_resume_minutes integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS handoff_reminder_minutes integer NOT NULL DEFAULT 15;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aglabs_assistant_handoff_auto_resume_check') THEN
    ALTER TABLE public.aglabs_assistant
      ADD CONSTRAINT aglabs_assistant_handoff_auto_resume_check
      CHECK (handoff_auto_resume_minutes = 0 OR handoff_auto_resume_minutes BETWEEN 15 AND 1440);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aglabs_assistant_handoff_reminder_check') THEN
    ALTER TABLE public.aglabs_assistant
      ADD CONSTRAINT aglabs_assistant_handoff_reminder_check
      CHECK (handoff_reminder_minutes = 0 OR handoff_reminder_minutes BETWEEN 5 AND 240);
  END IF;
END $$;

-- Copia o que a empresa já escolheu com 9035. Empresas sem linha em
-- aglabs_assistant leem os padrões no código.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'aglabs_attendants' AND column_name = 'auto_resume_minutes'
  ) THEN
    EXECUTE $sql$
      UPDATE public.aglabs_assistant s
         SET handoff_auto_resume_minutes = a.auto_resume_minutes,
             handoff_reminder_minutes = a.handoff_reminder_minutes
        FROM public.aglabs_attendants a
       WHERE a.account_id = s.account_id
    $sql$;
  END IF;
END $$;

ALTER TABLE public.aglabs_attendants
  DROP COLUMN IF EXISTS auto_resume_minutes,
  DROP COLUMN IF EXISTS handoff_reminder_minutes;

-- Encerrar devolve à IA em qualquer empresa. Só mexe na própria linha, então
-- não precisa mais de SECURITY DEFINER.
CREATE OR REPLACE FUNCTION public.aglabs_resume_agent_on_close()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'closed'
     AND OLD.status IS DISTINCT FROM NEW.status
     AND (NEW.ai_autoreply_disabled OR NEW.ai_reply_count > 0) THEN
    NEW.ai_autoreply_disabled := false;
    NEW.ai_reply_count := 0;
    NEW.ai_handoff_summary := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.aglabs_resume_agent_on_close() FROM PUBLIC, anon, authenticated;
