-- ============================================================
-- AG LABS 9004 — keep filled-in onboarding answers on invite redeem
-- ============================================================
-- redeem_invitation() deletes the caller's old account when it holds no
-- data. An aglabs_assistant row with default values is disposable, but
-- one with the business description, goals or a customised assistant is
-- data the person typed in. Instead of redefining redeem_invitation()
-- (an upstream function that upstream keeps changing), this guard makes
-- deleting such an account fail with the same error redeem_invitation
-- raises for other data, which rolls the whole redeem back.
-- ============================================================

CREATE OR REPLACE FUNCTION aglabs_assistant_has_data(target_account_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM aglabs_assistant a
    WHERE a.account_id = target_account_id
      AND (
        coalesce(btrim(a.business_summary), '') <> ''
        OR cardinality(a.goals) > 0
        OR a.name <> 'Tom'
        OR a.shape <> 'squircle'
        OR a.eyes <> 'oval'
        OR upper(a.color) <> '#2F6FED'
      )
  );
$$;

REVOKE ALL ON FUNCTION aglabs_assistant_has_data(UUID) FROM PUBLIC;

CREATE OR REPLACE FUNCTION aglabs_accounts_keep_assistant_data()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF aglabs_assistant_has_data(OLD.id) THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS aglabs_accounts_keep_assistant_data ON accounts;
CREATE TRIGGER aglabs_accounts_keep_assistant_data
  BEFORE DELETE ON accounts
  FOR EACH ROW EXECUTE FUNCTION aglabs_accounts_keep_assistant_data();
