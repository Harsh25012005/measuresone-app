import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { supabase } from '../supabase';

/**
 * The assistant's voice.
 *
 * Lines are read by Azure Speech neural voices (natural Gujarati, Hindi and Indian English) through
 * the `tts` Supabase function, which keeps the Azure key on the server. Each line is cut into
 * sentences; the next one is fetched while the current one plays, so there is no gap between them.
 * If the voice service can't be reached (offline, not set up, quota used up) the phone's own voice
 * reads the line instead, so the assistant never goes silent.
 */

export type VoiceLang = 'gu-IN' | 'hi-IN' | 'en-IN';

const MAX_CHUNK = 220; // the function accepts up to 400 characters; sentences stay well under it

let active: { player: AudioPlayer; stop: () => void } | null = null;
/** Bumped on every new line / stop, so a line that was replaced never fires its callbacks. */
let generation = 0;
/** Set after the voice service fails once, so the rest of the session goes straight to the phone voice. */
let serviceDownUntil = 0;

/** Sentence-sized pieces, each under the length limit. */
function splitForVoice(text: string): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?।])\s+/).filter(Boolean);
  const out: string[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer.trim()) out.push(buffer.trim());
    buffer = '';
  };
  for (const sentence of sentences) {
    if (sentence.length > MAX_CHUNK) {
      flush();
      let rest = sentence;
      while (rest.length > MAX_CHUNK) {
        const at = Math.max(rest.lastIndexOf(',', MAX_CHUNK), rest.lastIndexOf(' ', MAX_CHUNK));
        const cut = at > 40 ? at : MAX_CHUNK;
        out.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).replace(/^[,\s]+/, '');
      }
      buffer = rest;
      continue;
    }
    if ((buffer + ' ' + sentence).trim().length > MAX_CHUNK) flush();
    buffer = (buffer + ' ' + sentence).trim();
  }
  flush();
  return out;
}

/** Asks the `tts` function for one piece and saves it as an MP3 in the cache; resolves to its file URI. */
async function fetchChunk(text: string, lang: VoiceLang, index: number): Promise<string> {
  const { data, error } = await supabase.functions.invoke('tts', { body: { text, lang } });
  if (error) throw error;
  const audio = (data as { audio?: string } | null)?.audio;
  if (!audio) throw new Error('no audio returned');
  const uri = `${FileSystem.cacheDirectory}tts-${Date.now()}-${index}.mp3`;
  await FileSystem.writeAsStringAsync(uri, audio, { encoding: FileSystem.EncodingType.Base64 });
  return uri;
}

/** Plays one MP3; resolves when it finishes, rejects if it can't be played. */
function playFile(uri: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const player = createAudioPlayer({ uri });
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(startTimer);
      subscription.remove();
      if (active?.player === player) active = null;
      try {
        player.pause();
        player.remove();
      } catch {
        // already released
      }
      void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
      if (error) reject(error);
      else resolve();
    };
    // nothing playing after a few seconds means the file could not be played
    const startTimer = setTimeout(() => finish(new Error('playback timeout')), 8000);
    const subscription = player.addListener('playbackStatusUpdate', (status) => {
      if (status.playing) clearTimeout(startTimer);
      if (status.didJustFinish) finish();
    });
    active = { player, stop: () => finish(new Error('stopped')) };
    try {
      player.play();
    } catch (err) {
      finish(err instanceof Error ? err : new Error('play failed'));
    }
  });
}

/** Stops whatever the assistant is saying right now. */
export function stopSpeaking(): void {
  generation += 1;
  active?.stop();
  active = null;
  try {
    Speech.stop();
  } catch {
    // nothing to stop
  }
}

/** Reads `text` aloud, then calls `onDone` (also if the voice had to fall back to the phone's own). */
export async function speakAloud(text: string, lang: VoiceLang, onDone?: () => void): Promise<void> {
  stopSpeaking();
  const mine = generation;
  const pieces = splitForVoice(text);
  if (pieces.length === 0) {
    onDone?.();
    return;
  }
  const phoneVoice = () => {
    const finished = () => {
      if (mine === generation) onDone?.();
    };
    Speech.speak(text, { language: lang, onDone: finished, onError: finished });
  };
  if (Date.now() < serviceDownUntil) {
    phoneVoice();
    return;
  }
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldRouteThroughEarpiece: false }).catch(() => undefined);
    // fetch every piece up front (in parallel); play them back to back as they arrive
    const files = pieces.map((piece, i) => fetchChunk(piece, lang, i));
    files.forEach((f) => f.catch(() => undefined)); // errors are handled where each piece is awaited
    for (const file of files) {
      const uri = await file;
      if (mine !== generation) return;
      await playFile(uri);
    }
    if (mine === generation) onDone?.();
  } catch {
    if (mine !== generation) return; // replaced or stopped on purpose
    // online voice unavailable: don't keep retrying for a few minutes, use the phone's voice
    serviceDownUntil = Date.now() + 5 * 60 * 1000;
    phoneVoice();
  }
}
