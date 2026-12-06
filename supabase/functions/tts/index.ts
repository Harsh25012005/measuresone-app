// Text-to-speech for the AI assistant, using Azure Speech neural voices.
//
// The app never sees the Azure key: it calls this function (signed-in users only, because JWT
// verification is on) and gets back the spoken line as base64 MP3.
//
// Secrets (Supabase → Edge Functions → Secrets, or `supabase secrets set`):
//   AZURE_SPEECH_KEY     the Speech resource key
//   AZURE_SPEECH_REGION  the resource region, e.g. "centralindia"
//
// POST { text: string, lang: "gu-IN" | "hi-IN" | "en-IN" }  →  { audio: "<base64 mp3>" }

const VOICES: Record<string, string> = {
  'gu-IN': 'gu-IN-DhwaniNeural',
  'hi-IN': 'hi-IN-SwaraNeural',
  'en-IN': 'en-IN-NeerjaNeural',
};

const MAX_CHARS = 400;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) binary += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(binary);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const key = Deno.env.get('AZURE_SPEECH_KEY');
  const region = Deno.env.get('AZURE_SPEECH_REGION');
  if (!key || !region) return json({ error: 'Voice service is not configured' }, 500);

  let payload: { text?: unknown; lang?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
  const text = typeof payload.text === 'string' ? payload.text.trim() : '';
  const lang = typeof payload.lang === 'string' ? payload.lang : 'en-IN';
  const voice = VOICES[lang];
  if (!text) return json({ error: 'No text' }, 400);
  if (!voice) return json({ error: 'Unsupported language' }, 400);
  if (text.length > MAX_CHARS) return json({ error: 'Text too long' }, 413);

  const ssml =
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">` +
    `<voice name="${voice}">${escapeXml(text)}</voice></speak>`;

  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'truefit-tts',
    },
    body: ssml,
  });
  if (!res.ok) return json({ error: `Voice service error (${res.status})` }, 502);

  return json({ audio: toBase64(new Uint8Array(await res.arrayBuffer())) });
});
