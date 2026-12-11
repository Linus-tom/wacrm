-- AG LABS: transcript of an inbound voice message (issue #106).
--
-- The CRM transcribes customer audio once, with AG LABS' own speech-to-text
-- service, and keeps the text on the message: the team reads it under the
-- audio in the inbox, and Tom, the native agent and agents managed by AG LABS
-- (Bia, Jasmim…) get it as the customer's words. Null when the message is not
-- audio, the service is not configured or the transcription failed.
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS transcript TEXT;

COMMENT ON COLUMN public.messages.transcript IS
  'AG LABS: speech-to-text of an inbound audio message; null when not transcribed.';
