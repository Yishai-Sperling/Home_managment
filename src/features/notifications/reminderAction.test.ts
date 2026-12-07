import { describe, expect, it } from '@jest/globals';
import { parseReminderAction, wantsWidgetRefresh } from './reminderAction';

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

describe('wantsWidgetRefresh', () => {
  it('is true for the silent refresh and for visible home/shopping notifications', () => {
    expect(wantsWidgetRefresh({ data: { dataString: JSON.stringify({ action: 'refresh-widgets' }) } })).toBe(true);
    expect(wantsWidgetRefresh({ data: { dataString: JSON.stringify({ screen: 'home' }) } })).toBe(true);
    expect(wantsWidgetRefresh({ data: { screen: 'shopping' } })).toBe(true);
  });
  it('is false for other notifications and junk', () => {
    expect(wantsWidgetRefresh({ data: { screen: 'issues' } })).toBe(false);
    expect(wantsWidgetRefresh(null)).toBe(false);
    expect(wantsWidgetRefresh('x')).toBe(false);
  });
});
