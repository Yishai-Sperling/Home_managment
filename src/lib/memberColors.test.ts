import { describe, expect, it } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';
import { avatarColor } from '@/lib/avatarUtils';
import { watchMemberColors } from './memberColors';

describe('watchMemberColors', () => {
  it('assigns unique colors when the member directory is put in the cache (e.g. restored from storage)', () => {
    const qc = new QueryClient();
    const stop = watchMemberColors(qc.getQueryCache());
    const ids = ['mc-1', 'mc-2', 'mc-3', 'mc-4', 'mc-5', 'mc-6', 'mc-7', 'mc-8', 'mc-9'];
    qc.setQueryData(['members-dir', 'h1'], { members: ids.map((user_id) => ({ user_id })), profiles: [] });
    expect(new Set(ids.map(avatarColor)).size).toBe(ids.length);
    stop();
  });
  it('picks up a directory that is already in the cache', () => {
    const qc = new QueryClient();
    const ids = ['mc-a', 'mc-b', 'mc-c'];
    qc.setQueryData(['members-dir', 'h2'], { members: ids.map((user_id) => ({ user_id })), profiles: [] });
    const stop = watchMemberColors(qc.getQueryCache());
    expect(new Set(ids.map(avatarColor)).size).toBe(3);
    stop();
  });
});
