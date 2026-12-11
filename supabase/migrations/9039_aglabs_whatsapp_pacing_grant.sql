-- AG LABS: upstream migration 067 made whatsapp_config server-only for the
-- authenticated role (only mirror_inbound_media stays editable). The
-- Evolution broadcast pacing added in 9002 is a plain account setting edited
-- by admins in Configurações → WhatsApp, not an identity column, so it gets
-- the same column-level grant. Row access is still the whatsapp_config_update
-- policy (account admins only) and the 9002 CHECK keeps the values sane.
GRANT UPDATE (
  aglabs_broadcast_min_delay_s,
  aglabs_broadcast_max_delay_s,
  aglabs_broadcast_daily_limit
) ON whatsapp_config TO authenticated;
