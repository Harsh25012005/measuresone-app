import type { Lang } from './intents';

/**
 * Delivery dates for the assistant: reading one out of a spoken or typed answer, and saying one back.
 * Handles English, Hindi and Gujarati (script or Roman), relative words ("tomorrow", "kal", "કાલે"),
 * "in 3 days", and calendar dates ("15 nov", "15/11", just "15").
 */

const MONTHS: Record<Lang, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  gu: ['જાન્યુઆરી', 'ફેબ્રુઆરી', 'માર્ચ', 'એપ્રિલ', 'મે', 'જૂન', 'જુલાઈ', 'ઓગસ્ટ', 'સપ્ટેમ્બર', 'ઓક્ટોબર', 'નવેમ્બર', 'ડિસેમ્બર'],
};

const WEEKDAYS: Record<Lang, string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  gu: ['રવિવાર', 'સોમવાર', 'મંગળવાર', 'બુધવાર', 'ગુરુવાર', 'શુક્રવાર', 'શનિવાર'],
};

/** English month names/abbreviations as they are spoken or typed (index = month 0..11). */
const EN_MONTH_WORDS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Hindi / Gujarati month words, matched by prefix. */
const NATIVE_MONTH_WORDS: string[][] = [
  ['जनवरी', 'જાન્યુ'],
  ['फरवरी', 'फ़रवरी', 'ફેબ્રુ'],
  ['मार्च', 'માર્ચ'],
  ['अप्रैल', 'એપ્રિલ'],
  ['मई', 'મે'],
  ['जून', 'જૂન'],
  ['जुलाई', 'જુલાઈ'],
  ['अगस्त', 'ઓગસ્ટ'],
  ['सितंबर', 'सितम्बर', 'સપ્ટે'],
  ['अक्टूबर', 'ઓક્ટો'],
  ['नवंबर', 'नवम्बर', 'નવે'],
  ['दिसंबर', 'दिसम्बर', 'ડિસે'],
];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Gujarati and Devanagari digits → ASCII, so "૧૫" and "१५" read as 15. */
function asciiDigits(text: string): string {
  return text.replace(/[૦-૯]/g, (c) => String(c.charCodeAt(0) - 0x0ae6)).replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966));
}

/** A real calendar date for day/month, rolled to the next year if that day has already passed. */
function upcoming(day: number, month: number, today: Date): Date | null {
  if (day < 1 || day > 31 || month < 0 || month > 11) return null;
  let d = new Date(today.getFullYear(), month, day);
  if (d.getMonth() !== month) return null; // e.g. 31 February
  if (d < today) d = new Date(today.getFullYear() + 1, month, day);
  return d.getMonth() === month ? d : null;
}

/** Reads a delivery date from what the owner said, or null when no date can be made out. */
export function parseDeliveryDate(input: string, now: Date = new Date()): Date | null {
  const text = asciiDigits(input.toLowerCase()).trim();
  if (!text) return null;
  const today = startOfDay(now);
  const has = (...words: string[]) => words.some((w) => text.includes(w));

  // relative words — the longer phrases first so "day after tomorrow" isn't read as "tomorrow"
  if (has('day after', 'parso', 'parson', 'परसों', 'परसो', 'પરમ દિવસ', 'પરમદિવસ', 'પરમ')) return addDays(today, 2);
  const inDays = text.match(/(\d{1,3})\s*(?:day|days|din|दिन|દિવસ|દિન)/);
  if (inDays) return addDays(today, Math.min(Number(inDays[1]), 365));
  if (has('next week', 'agle hafte', 'अगले हफ्ते', 'આવતા અઠવાડિયે')) return addDays(today, 7);
  if (has('tomorrow', 'tmrw', 'kal', 'कल', 'કાલે', 'કાલ')) return addDays(today, 1);
  if (has('today', 'aaj', 'आज', 'આજે', 'આજ')) return today;

  // "15 nov", "nov 15", "15 november"
  const numberMatch = text.match(/\d{1,2}/);
  let month = EN_MONTH_WORDS.findIndex((w) => text.includes(w));
  if (month < 0) month = NATIVE_MONTH_WORDS.findIndex((words) => words.some((w) => text.includes(w)));
  if (numberMatch && month >= 0) return upcoming(Number(numberMatch[0]), month, today);

  // "15/11", "15-11", "15.11"
  const slash = text.match(/(\d{1,2})\s*[/.-]\s*(\d{1,2})/);
  if (slash) return upcoming(Number(slash[1]), Number(slash[2]) - 1, today);

  // just a day of the month: "15" — this month, or next month if it has gone by
  if (numberMatch && /^\D*\d{1,2}\D*$/.test(text)) {
    const day = Number(numberMatch[0]);
    if (day >= 1 && day <= 31) {
      let d = new Date(today.getFullYear(), today.getMonth(), day);
      if (d.getMonth() !== today.getMonth() || d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
      return d.getDate() === day ? d : null;
    }
  }
  return null;
}

/** "Friday, 14 November" in the owner's language — used both on screen and read aloud. */
export function formatSpokenDate(date: Date, lang: Lang): string {
  return `${WEEKDAYS[lang][date.getDay()]}, ${date.getDate()} ${MONTHS[lang][date.getMonth()]}`;
}

/** YYYY-MM-DD in local time (toISOString would shift the day for part of every local day). */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
