import { describe, expect, it, jest } from '@jest/globals';

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-location', () => ({ Accuracy: { Balanced: 3 } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
jest.mock('./task', () => ({ applyAutoPresence: jest.fn(), flushPendingPresence: jest.fn(), readConfig: jest.fn() }));
jest.mock('./log', () => ({ logGeo: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { verdictFromLocations } = require('./keepAlive') as typeof import('./keepAlive');

const home = { lat: 32.0853, lng: 34.7818, radius: 150 };
const at = (lat: number, lng: number, accuracy: number | null, timestamp: number) => ({ coords: { latitude: lat, longitude: lng, accuracy }, timestamp });

describe('שירות "שמור ער"', () => {
  it('בבית כשהמיקום העדכני בתוך הרדיוס', () => {
    expect(verdictFromLocations([at(32.0853, 34.7818, 20, 1)], home)?.verdict).toBe('home');
  });
  it('לוקח את המיקום העדכני ביותר, גם כשהוא לא אחרון ברשימה', () => {
    const far = at(32.1, 34.8, 20, 5);
    const near = at(32.0853, 34.7818, 20, 1);
    expect(verdictFromLocations([far, near], home)?.verdict).toBe('away');
  });
  it('לא ברור כשהמדידה לא מדויקת ליד הגבול', () => {
    expect(verdictFromLocations([at(32.0868, 34.7818, 200, 1)], home)?.verdict).toBe('unknown');
  });
  it('בלי מיקומים אין החלטה', () => {
    expect(verdictFromLocations([], home)).toBeNull();
  });
});
