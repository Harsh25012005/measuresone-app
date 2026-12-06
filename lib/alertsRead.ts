import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Remembers which reminders the owner has already looked at, so the bell's red count only shows
 * reminders that are new. Stored per shop on the device. A reminder's id changes when its situation
 * changes (e.g. "due tomorrow" becomes "due today"), so it counts as new again at that point.
 */
const key = (shopId: string) => `measuresone:readAlerts:${shopId}`;

export async function getReadAlertIds(shopId: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(key(shopId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Marks exactly the given reminders as read (anything no longer current is dropped, keeping the list small). */
export async function markAlertsRead(shopId: string, currentIds: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(key(shopId), JSON.stringify(currentIds));
  } catch {
    // not worth interrupting the screen for; the count just stays until the next visit
  }
}
