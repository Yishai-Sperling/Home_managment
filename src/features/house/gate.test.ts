import { describe, expect, it } from '@jest/globals';
import { QueryClient, QueryObserver } from '@tanstack/query-core';
import { gateState } from './gate';

const base = { sessionLoading: false, signedIn: true };

describe('gateState', () => {
  it('ממתין בזמן שחזור המטמון (isLoading=false אבל עדיין אין פרופיל)', () => {
    const client = new QueryClient();
    const options = client.defaultQueryOptions({ queryKey: ['profile', 'u'], queryFn: async () => null });
    const restoring = new QueryObserver(client, options).getOptimisticResult({ ...options, _optimisticResults: 'isRestoring' });
    expect(restoring.isLoading).toBe(false); // המלכודת שגרמה לבאג
    expect(gateState({ ...base, profile: restoring })).toBe('loading');
  });

  it('טעינת פרופיל שנכשלה היא שגיאה, לא "אין בית"', () => {
    expect(gateState({ ...base, profile: { data: undefined, isError: true } })).toBe('error');
  });

  it('נתונים שמורים נשארים בתוקף גם כשהרענון נכשל', () => {
    expect(gateState({ ...base, profile: { data: { current_house_id: 'h' }, isError: true } })).toBe('ready');
  });

  it('"אין בית" רק כשהפרופיל נטען ואין בו בית', () => {
    expect(gateState({ ...base, profile: { data: { current_house_id: null }, isError: false } })).toBe('no-house');
  });

  it('התחברות', () => {
    const profile = { data: undefined, isError: false };
    expect(gateState({ sessionLoading: true, signedIn: false, profile })).toBe('loading');
    expect(gateState({ sessionLoading: false, signedIn: false, profile })).toBe('signed-out');
  });
});
