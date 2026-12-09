-- Run with `supabase test db --local`. All identities and conversations are synthetic.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(25);

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('10000000-0000-4000-8000-000000000001', 'orders-owner@example.invalid', '{"full_name":"Company A"}'),
  ('10000000-0000-4000-8000-000000000002', 'orders-other@example.invalid', '{"full_name":"Company B"}'),
  ('10000000-0000-4000-8000-000000000003', 'orders-agent@example.invalid', '{}'),
  ('10000000-0000-4000-8000-000000000004', 'orders-viewer@example.invalid', '{}'),
  ('10000000-0000-4000-8000-000000000005', 'orders-entitled@example.invalid', '{}');
DO $$
BEGIN
  PERFORM set_config('test.orders_a', (SELECT account_id::text FROM public.profiles
    WHERE user_id = '10000000-0000-4000-8000-000000000001'), true);
  PERFORM set_config('test.orders_b', (SELECT account_id::text FROM public.profiles
    WHERE user_id = '10000000-0000-4000-8000-000000000002'), true);
  PERFORM set_config('test.orders_entitled', (SELECT account_id::text FROM public.profiles
    WHERE user_id = '10000000-0000-4000-8000-000000000005'), true);
END $$;
UPDATE public.profiles
SET account_id = current_setting('test.orders_a')::uuid,
    account_role = CASE WHEN user_id = '10000000-0000-4000-8000-000000000003'
                        THEN 'agent'::public.account_role_enum ELSE 'viewer' END
WHERE user_id IN ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004');
INSERT INTO public.aglabs_account_modules (account_id, module_key)
VALUES (current_setting('test.orders_a')::uuid, 'orders'),
       (current_setting('test.orders_entitled')::uuid, 'orders');
INSERT INTO public.contacts (id, account_id, user_id, phone, name) VALUES
  ('20000000-0000-4000-8000-000000000001', current_setting('test.orders_a')::uuid,
   '10000000-0000-4000-8000-000000000001', '15550101001', 'Contact A'),
  ('20000000-0000-4000-8000-000000000002', current_setting('test.orders_b')::uuid,
   '10000000-0000-4000-8000-000000000002', '15550101002', 'Contact B');
INSERT INTO public.conversations (id, account_id, user_id, contact_id, assigned_agent_id) VALUES
  ('30000000-0000-4000-8000-000000000001', current_setting('test.orders_a')::uuid,
   '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', NULL),
  ('30000000-0000-4000-8000-000000000002', current_setting('test.orders_b')::uuid,
   '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002');

SET LOCAL ROLE anon;
SELECT throws_ok('SELECT * FROM public.aglabs_account_modules', '42501', NULL, 'anonymous users cannot read grants');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" TO '10000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*) FROM public.aglabs_account_modules), 1::bigint, 'owner sees its own grant');
SELECT throws_ok($$INSERT INTO public.aglabs_account_modules (account_id, module_key)
  VALUES (current_setting('test.orders_b')::uuid, 'orders')$$, '42501', NULL, 'owner cannot self-provision a grant');
SELECT throws_ok($$DELETE FROM public.aglabs_account_modules
  WHERE account_id = current_setting('test.orders_a')::uuid$$, '42501', NULL, 'owner cannot revoke a grant');
SELECT throws_ok($$SELECT public.aglabs_apply_order_handoff(current_setting('test.orders_a')::uuid,
  '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  1, 'called', now(), '10000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'owner cannot ingest a handoff');

SET LOCAL "request.jwt.claim.sub" TO '10000000-0000-4000-8000-000000000004';
SELECT is((SELECT count(*) FROM public.aglabs_account_modules), 0::bigint, 'viewer cannot read the grant');
SET LOCAL "request.jwt.claim.sub" TO '10000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*) FROM public.aglabs_account_modules), 0::bigint, 'another company cannot read the grant');
SELECT is((SELECT count(*) FROM public.notifications WHERE type = 'conversation_assigned'), 1::bigint,
  'a disabled company keeps its regular assignment notifications');
RESET ROLE;
SET LOCAL "request.jwt.claim.sub" TO '';

SET LOCAL ROLE service_role;
SELECT throws_ok($$SELECT public.aglabs_apply_order_handoff(current_setting('test.orders_a')::uuid,
  '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001',
  1, 'called', now(), '10000000-0000-4000-8000-000000000003')$$, '23503', NULL, 'conversation must belong to the same company');
SELECT throws_ok($$SELECT public.aglabs_apply_order_handoff(current_setting('test.orders_a')::uuid,
  '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  1, 'called', now(), '10000000-0000-4000-8000-000000000002')$$, '42501', NULL, 'recipient must belong to the same company');
SELECT throws_ok($$SELECT public.aglabs_apply_order_handoff(current_setting('test.orders_a')::uuid,
  '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  1, 'called', now(), '10000000-0000-4000-8000-000000000004')$$, '42501', NULL, 'viewer cannot receive a handoff');
SELECT throws_ok($$SELECT public.aglabs_apply_order_handoff(current_setting('test.orders_b')::uuid,
  '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001',
  1, 'called', now(), '10000000-0000-4000-8000-000000000002')$$, '42501', NULL, 'disabled company cannot ingest a handoff');
SELECT ok(public.aglabs_apply_order_handoff(current_setting('test.orders_a')::uuid,
  '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  1, 'called', now(), '10000000-0000-4000-8000-000000000003'), 'valid handoff creates an alert');
SELECT is(public.aglabs_apply_order_handoff(current_setting('test.orders_a')::uuid,
  '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  1, 'called', now(), '10000000-0000-4000-8000-000000000003'), false, 'retry of same event is ignored');
SELECT is(public.aglabs_apply_order_handoff(current_setting('test.orders_a')::uuid,
  '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  1, 'called', now(), '10000000-0000-4000-8000-000000000001'), false, 'retry with a changed valid recipient is also ignored');
RESET ROLE;

SELECT is((SELECT assigned_agent_id FROM public.conversations
  WHERE id = '30000000-0000-4000-8000-000000000001'), NULL::uuid, 'handoff never assigns the conversation');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" TO '10000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*) FROM public.notifications WHERE type = 'agent_handoff_requested'), 0::bigint,
  'same-company teammate who is not the recipient does not see the alert');
SET LOCAL "request.jwt.claim.sub" TO '10000000-0000-4000-8000-000000000003';
SELECT is((SELECT count(*) FROM public.aglabs_account_modules), 1::bigint, 'agent sees its company grant');
SELECT is((SELECT count(*) FROM public.notifications WHERE type = 'agent_handoff_requested'), 1::bigint,
  'recipient gets one alert');
SELECT is((SELECT conversation_id FROM public.notifications WHERE type = 'agent_handoff_requested'),
  '30000000-0000-4000-8000-000000000001'::uuid, 'alert links the exact CRM conversation');
UPDATE public.notifications SET read_at = now() WHERE type = 'agent_handoff_requested';
SELECT is((SELECT count(*) FROM public.notifications WHERE type = 'agent_handoff_requested' AND read_at IS NOT NULL),
  1::bigint, 'recipient can mark the native alert as read');
RESET ROLE;

DELETE FROM public.aglabs_account_modules WHERE account_id = current_setting('test.orders_a')::uuid;
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM public.notifications WHERE type = 'agent_handoff_requested'), 0::bigint,
  'revoking the module hides old handoff alerts');
RESET ROLE;
-- An otherwise empty company with a provisioned module is not disposable.
INSERT INTO public.account_invitations (account_id, token_hash, role, created_by_user_id, expires_at)
VALUES (current_setting('test.orders_b')::uuid, 'test-orders-entitlement', 'agent',
  '10000000-0000-4000-8000-000000000002', now() + interval '1 hour');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub" TO '10000000-0000-4000-8000-000000000005';
SELECT throws_ok($$SELECT public.redeem_invitation('test-orders-entitlement')$$, '23505',
  'Your account already contains data; sign up with a different email to join this one',
  'accepting an invitation cannot delete a provisioned account');
SELECT is((SELECT count(*) FROM public.aglabs_account_modules
  WHERE account_id = current_setting('test.orders_entitled')::uuid), 1::bigint, 'provisioning survives');
RESET ROLE;
DELETE FROM public.aglabs_account_modules WHERE account_id = current_setting('test.orders_entitled')::uuid;
SET LOCAL ROLE authenticated;
SELECT is(public.redeem_invitation('test-orders-entitlement'), current_setting('test.orders_b')::uuid,
  'after revocation the otherwise empty account can accept the invitation');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
