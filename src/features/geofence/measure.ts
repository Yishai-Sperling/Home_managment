import * as Location from 'expo-location';
import { classifyPosition, distanceMeters } from './geo';

export interface HomeLocation { lat: number; lng: number; radius: number }

export interface HomeReading {
  distance: number;
  accuracy: number | null;
  verdict: 'home' | 'away' | 'unknown';
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

/** מודד את המרחק מהבית. משתמש במיקום ישן רק אם הוא מהדקה האחרונה ומדויק; אחרת מבקש מיקום עדכני. */
export async function measureAgainstHome(home: HomeLocation, fresh = false): Promise<HomeReading | null> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (!fg.granted) return null;
    let pos: Location.LocationObject | null = null;
    if (!fresh) pos = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 150 });
    if (!pos) pos = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 20_000);
    // בתוך בניין ה-GPS איטי: עדיף מיקום שמור מהדקות האחרונות (גם פחות מדויק) מאשר לא לדעת
    if (!pos) pos = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }).catch(() => null);
    if (!pos) return null;
    const distance = distanceMeters(
      { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
      { latitude: home.lat, longitude: home.lng },
    );
    const accuracy = pos.coords.accuracy ?? null;
    return { distance, accuracy, verdict: classifyPosition(distance, accuracy, home.radius) };
  } catch {
    return null;
  }
}
