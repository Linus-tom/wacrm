-- A row is an internal grant, not a preference or a plan name. No company
-- is backfilled; an existing customer or new signup gets no modules by default.
CREATE TABLE public.aglabs_account_modules (
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  module_key text NOT NULL CHECK (module_key IN ('orders')),
  enabled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, module_key)
);

ALTER TABLE public.aglabs_account_modules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.aglabs_account_modules FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.aglabs_account_modules TO authenticated, service_role;

-- Customers (even owners) may see their grants but never provision them.
CREATE POLICY account_modules_select ON public.aglabs_account_modules
  FOR SELECT TO authenticated
  USING ((SELECT public.is_account_member(account_id, 'agent')));
