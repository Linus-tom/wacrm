-- AG LABS: com agente gerenciado (Bia, Jasmim…), encerrar a conversa devolve
-- o atendimento ao agente.
--
-- Depois de uma transferência (ou de "Assumir"), a conversa fica pausada para
-- o agente até alguém clicar em "Retomar IA" (comportamento do upstream). Com
-- agente gerenciado isso deixava o cliente sem resposta em todas as conversas
-- futuras dele, mesmo depois de a equipe resolver e encerrar. Agora, ao
-- encerrar, a pausa e a cota de respostas zeram: a próxima mensagem do cliente
-- volta a ser atendida pelo agente. Quem está como responsável continua
-- (upstream: com responsável humano o agente não responde), e contas sem
-- agente gerenciado seguem exatamente como no upstream.

CREATE OR REPLACE FUNCTION public.aglabs_resume_agent_on_close()
RETURNS trigger
LANGUAGE plpgsql
-- Lê aglabs_attendants (só service_role tem acesso): o encerramento pode vir
-- de uma sessão do navegador. Funções de gatilho não podem ser chamadas
-- diretamente.
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'closed'
     AND OLD.status IS DISTINCT FROM NEW.status
     AND (NEW.ai_autoreply_disabled OR NEW.ai_reply_count > 0)
     AND EXISTS (
       SELECT 1 FROM public.aglabs_attendants a
       WHERE a.account_id = NEW.account_id AND a.enabled
     ) THEN
    NEW.ai_autoreply_disabled := false;
    NEW.ai_reply_count := 0;
    NEW.ai_handoff_summary := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.aglabs_resume_agent_on_close() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS aglabs_resume_agent_on_close ON public.conversations;
CREATE TRIGGER aglabs_resume_agent_on_close
  BEFORE UPDATE OF status ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.aglabs_resume_agent_on_close();
