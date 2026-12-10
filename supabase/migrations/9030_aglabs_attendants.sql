-- Atendente personalizado pela AG LABS (ex.: Bia da clínica, Jasmim da loja).
--
-- Separado de ai_configs: ai_configs continua sendo a IA que a empresa conecta
-- para o Tom e para o atendente nativo. Quando existe uma linha aqui, quem
-- responde aos clientes no WhatsApp é o agente externo (servidor da AG LABS,
-- API compatível com OpenAI) e a empresa só pausa/retoma e muda o avatar.
-- Endereço, chave e comportamento são definidos pela AG LABS: a tabela só é
-- lida e escrita pelo servidor (service_role); sessões do navegador usam a
-- rota /api/aglabs/attendant, que devolve apenas o resumo sem segredos.

CREATE TABLE public.aglabs_attendants (
  account_id uuid PRIMARY KEY
    CONSTRAINT aglabs_attendant_account_fk REFERENCES public.accounts(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  -- Endpoint OpenAI-compatível do agente (https obrigatório).
  base_url text NOT NULL CHECK (base_url ~ '^https://[^\s]+$' AND length(base_url) <= 500),
  model text NOT NULL CHECK (length(btrim(model)) BETWEEN 1 AND 120),
  -- Chave do endpoint, cifrada com ENCRYPTION_KEY (mesmo formato de ai_configs).
  api_key text NOT NULL CHECK (length(api_key) BETWEEN 20 AND 8000),
  -- AG LABS liga/desliga; a empresa só pausa/retoma (paused).
  enabled boolean NOT NULL DEFAULT false,
  paused boolean NOT NULL DEFAULT false,
  max_replies_per_conversation integer NOT NULL DEFAULT 30
    CHECK (max_replies_per_conversation BETWEEN 1 AND 200),
  -- Quem recebe a notificação quando o agente passa a conversa para a equipe;
  -- nulo = donos e administradores da empresa.
  handoff_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Módulos que o agente pode usar pelas ferramentas do CRM.
  modules text[] NOT NULL DEFAULT '{}'
    CHECK (modules <@ ARRAY['agenda']::text[]),
  -- Regras do módulo Agenda para o agente: antecedência mínima em horas.
  agenda_notice_hours integer NOT NULL DEFAULT 0
    CHECK (agenda_notice_hours BETWEEN 0 AND 720),
  -- Até quantos dias à frente o agente pode marcar.
  agenda_horizon_days integer NOT NULL DEFAULT 30
    CHECK (agenda_horizon_days BETWEEN 1 AND 90),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.aglabs_attendants ENABLE ROW LEVEL SECURITY;
-- Sem políticas: nenhuma sessão do navegador lê ou escreve a tabela.
REVOKE ALL ON public.aglabs_attendants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aglabs_attendants TO service_role;

COMMENT ON TABLE public.aglabs_attendants IS
  'AG LABS: atendente externo gerenciado por empresa. Somente service_role; segredos cifrados.';

-- Notificação própria quando o atendente passa a conversa para a equipe.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('conversation_assigned', 'ai_handoff'));
