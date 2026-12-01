# Sarvam voice — setup (about 10 minutes)

The code is built and tested with a stand-in for Sarvam; **it has not yet talked to the real Sarvam service** (the build machine could not reach it). The "Test the voice service" button in Settings → Voice does that check for you.

1. **Sarvam key:** sign up at the Sarvam dashboard, create an API key, check the free credit and add a payment method if it asks.
2. **Supabase → SQL Editor:** run `supabase/migrations/0012_voice_usage.sql` (a daily counter that protects your credit).
3. **Supabase → Edge Functions → New function** named `sarvam`: paste `supabase/functions/sarvam/index.ts`. Turn **Verify JWT off** (the function checks the signed-in owner itself).
4. **Supabase → Edge Functions → Secrets:** add `SARVAM_API_KEY`. Optional: `SARVAM_STT_MODEL` (default `saaras:v3`), `SARVAM_TTS_MODEL` (`bulbul:v2`), `SARVAM_TTS_SPEAKER` (`anushka`), `SARVAM_CHAT_MODEL` (`sarvam-30b`), `SARVAM_DAILY_CAP` (calls per person per day, default 400; one exchange is about 2 calls).
5. **Vercel → Environment Variables:** `EXPO_PUBLIC_SARVAM_FUNCTION` = `1`, then redeploy.
6. Open the app → Settings → Voice → **Test the voice service**. It lists `tts: ok`, `chat: ok` (or the exact error, e.g. a wrong model name: change the secret above). Speech-to-text is proven by simply talking to the assistant.

How it behaves: you speak → Sarvam turns it into text and says which language it was → the answer is in that same language (English, Hindi, Marathi) and is spoken by Sarvam. Questions the built-in rules cannot answer go to Sarvam's chat model, which only chooses read-only tools (the app runs them on your own data; all numbers come from code). If Sarvam is unreachable, out of credit or over the daily cap, the app pauses it for 5 minutes and uses the free phone voice, so talking always works. Saving is still only by your tap. Audio is not stored by us. Works in the browser / installed web app; the native app keeps the phone voice for now.
