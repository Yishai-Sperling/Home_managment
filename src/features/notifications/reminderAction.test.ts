import { describe, expect, it } from '@jest/globals';
import { parseReminderAction } from './reminderAction';

const action = { action: 'cancel-reminders', ids: ['reminder:event:1', 'other:2'] };

describe('parseReminderAction', () => {
  it('reads a plain data object', () => {
    expect(parseReminderAction({ data: action })).toEqual({ action: 'cancel-reminders', ids: ['reminder:event:1'] });
  });
  it('reads Android dataString (JSON) with a nested body', () => {
    const payload = { notification: null, data: { dataString: JSON.stringify({ title: null, body: JSON.stringify(action) }) } };
    expect((parseReminderAction(payload) as { ids: string[] } | null)?.ids).toEqual(['reminder:event:1']);
  });
  it('reads dataString that is the action itself', () => {
    expect((parseReminderAction({ data: { dataString: JSON.stringify(action) } }) as { ids: string[] } | null)?.ids).toEqual(['reminder:event:1']);
  });
  it('ignores unrelated payloads and non-reminder ids', () => {
    expect(parseReminderAction({ data: { screen: 'issues' } })).toBeNull();
    expect(parseReminderAction(null)).toBeNull();
    expect(parseReminderAction({ data: { action: 'cancel-reminders', ids: ['x'] } })).toBeNull();
    expect(parseReminderAction('not json')).toBeNull();
  });
  it('reads a refresh-widgets action', () => {
    expect(parseReminderAction({ data: { dataString: JSON.stringify({ action: 'refresh-widgets' }) } })).toEqual({ action: 'refresh-widgets' });
  });
});
