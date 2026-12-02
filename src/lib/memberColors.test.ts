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
  it('uses the toothbrush color chosen by a member and keeps others different from it', () => {
    const qc = new QueryClient();
    const stop = watchMemberColors(qc.getQueryCache());
    const ids = ['tb-1', 'tb-2', 'tb-3'];
    qc.setQueryData(['members-dir', 'h3'], {
      members: ids.map((user_id) => ({ user_id })),
      profiles: [{ id: 'tb-2', toothbrush_color: '#8B5CF6' }],
    });
    expect(avatarColor('tb-2')).toBe('#8B5CF6');
    expect(new Set(ids.map(avatarColor)).size).toBe(3);
    // שינוי הבחירה מעדכן את הצבע
    qc.setQueryData(['members-dir', 'h3'], {
      members: ids.map((user_id) => ({ user_id })),
      profiles: [{ id: 'tb-2', toothbrush_color: '#F97316' }],
    });
    expect(avatarColor('tb-2')).toBe('#F97316');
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
