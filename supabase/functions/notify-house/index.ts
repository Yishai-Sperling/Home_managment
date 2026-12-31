// notify-house — Supabase Edge Function (Deno)
// מקבלת Database Webhook (INSERT; ובנוסף UPDATE על issues — handleIssueUpdate, על house_members — handlePresenceUpdate,
// ועל shopping_items — "נקנה" למי שהוסיף, handleBought) ושולחת לכל חברי הבית מלבד מי שביצע את הפעולה:
//  - התראת Push דרך Expo Push (תמיד, לפי הטבלה push_tokens)
//  - התראת דפדפן (Web Push) למי שהפעיל התראות באתר, לפי web_push_subscriptions
//  - מייל HTML בעברית (RTL) דרך Resend (רק אם הוגדרו RESEND_API_KEY ו-MAIL_FROM)
//
// Secrets: WEBHOOK_SECRET (חובה), RESEND_API_KEY ו-MAIL_FROM (אופציונליים)
// (SUPABASE_URL ו-SUPABASE_SERVICE_ROLE_KEY מוזרקים אוטומטית)

import { createClient } from "npm:@supabase/supabase-js@2";
import { generateVapidKeys, sendWebPush, type VapidKeys, type WebPushSubscription } from "./webpush.ts";
import { BOUGHT_BATCH_MS, type BoughtCheck, boughtCheck, buildBoughtBody } from "./bought.ts";

// משימות רקע שממשיכות אחרי שהתשובה נשלחה (Supabase Edge Runtime)
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

type Table = "shopping_items" | "car_reservations" | "car_recurring_rules" | "announcements" | "issues";

interface WebhookPayload {
  type: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  schema?: string;
  record: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
}

const ACTOR_COLUMN: Record<Table, string> = {
  shopping_items: "added_by",
  car_reservations: "user_id",
  car_recurring_rules: "user_id",
  announcements: "created_by",
  issues: "created_by",
};

// מפתח ב-profiles.notify_prefs לכל טבלה (חסר = מקבלים)
const PREF_KEY: Record<Table, string> = {
  shopping_items: "shopping",
  car_reservations: "car",
  car_recurring_rules: "car",
  announcements: "announcements",
  issues: "issues",
};

const WEEKDAY_LETTERS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

// [0,1,2,3,4] -> "א׳–ה׳"; [0,2,3,6] -> "א׳, ג׳–ד׳, ש׳"
function fmtDays(days: unknown): string {
  const ds = [...new Set((Array.isArray(days) ? days : []).map(Number).filter((d) => d >= 0 && d <= 6))]
    .sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < ds.length;) {
    let j = i;
    while (j + 1 < ds.length && ds[j + 1] === ds[j] + 1) j++;
    if (j > i) parts.push(`${WEEKDAY_LETTERS[ds[i]]}–${WEEKDAY_LETTERS[ds[j]]}`);
    else for (let k = i; k <= j; k++) parts.push(WEEKDAY_LETTERS[ds[k]]);
    i = j + 1;
  }
  return parts.join(", ");
}

function fmtTime(v: unknown): string {
  return String(v ?? "").slice(0, 5);
}

function fmtRecurring(r: Record<string, unknown>): string {
  return `${fmtDays(r.days)} · ${fmtTime(r.start_time)}–${fmtTime(r.end_time)}`;
}

const SHOPPING_CATEGORY: Record<string, string> = {
  groceries: "מצרכים", cleaning: "ניקיון", pharmacy: "פארמה", other: "אחר",
};
const ANNOUNCEMENT_TYPE: Record<string, string> = {
  general: "כללי", event: "אירוע", reminder: "תזכורת", visit: "ביקור",
};
const PRIORITY: Record<string, string> = { low: "נמוכה", normal: "רגילה", high: "גבוהה" };
const ISSUE_CATEGORY: Record<string, string> = {
  plumbing: "אינסטלציה", electric: "חשמל", heating: "חימום", appliances: "מכשירים", general: "כללי",
};
const URGENCY: Record<string, string> = { low: "נמוכה", normal: "רגילה", urgent: "דחוף" };

function esc(v: unknown): string {
  return String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtDate(v: unknown): string {
  if (!v) return "";
  const d = new Date(String(v));
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleString("he-IL", {
    timeZone: "Asia/Jerusalem",
    dateStyle: "short",
    timeStyle: "short",
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const len = Math.max(ea.length, eb.length);
  for (let i = 0; i < len; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

function row(label: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  return `<tr><td style="padding:4px 0 4px 12px;color:#6b7280;white-space:nowrap">${esc(label)}</td><td style="padding:4px 0">${esc(value)}</td></tr>`;
}

function buildMessage(
  table: Table,
  r: Record<string, unknown>,
  actor: string,
  house: string,
): { subject: string; headline: string; rows: string } {
  switch (table) {
    case "shopping_items":
      return {
        subject: `${house}: ${actor} הוסיף/ה לרשימת הקניות`,
        headline: `${actor} הוסיף/ה פריט לרשימת הקניות`,
        rows: row("פריט", r.name) + row("כמות", r.quantity) +
          row("קטגוריה", SHOPPING_CATEGORY[String(r.category)] ?? r.category),
      };
    case "car_reservations":
      return {
        subject: `${house}: ${actor} הזמין/ה את הרכב`,
        headline: `${actor} הזמין/ה את הרכב`,
        rows: row("מתאריך", fmtDate(r.starts_at)) + row("עד", fmtDate(r.ends_at)) +
          row("מטרה", r.purpose) + row("הערות", r.notes),
      };
    case "car_recurring_rules":
      return {
        subject: `${house}: ${actor} שריינ/ה את הרכב בקביעות`,
        headline: `${actor} שריינ/ה את הרכב בקביעות`,
        rows: row("ימים", fmtDays(r.days)) + row("שעות", `${fmtTime(r.start_time)}–${fmtTime(r.end_time)}`) +
          row("מטרה", r.purpose) + row("עד תאריך", r.ends_on),
      };
    case "announcements":
      return {
        subject: `${house}: הודעה חדשה - ${r.title ?? ""}`,
        headline: `${actor} פרסם/ה הודעה חדשה`,
        rows: row("כותרת", r.title) + row("תוכן", r.body) +
          row("סוג", ANNOUNCEMENT_TYPE[String(r.type)] ?? r.type) +
          row("עדיפות", PRIORITY[String(r.priority)] ?? r.priority) +
          row("תאריך האירוע", fmtDate(r.event_date)),
      };
    case "issues":
      return {
        subject: `${house}: תקלה חדשה - ${r.title ?? ""}`,
        headline: `${actor} דיווח/ה על תקלה`,
        rows: row("כותרת", r.title) + row("תיאור", r.description) +
          row("קטגוריה", ISSUE_CATEGORY[String(r.category)] ?? r.category) +
          row("דחיפות", URGENCY[String(r.urgency)] ?? r.urgency),
      };
  }
}

/** שורת "סיבה: ..." להתראה על שריון רכב, כשהוזנה מטרה. */
function purposeLine(r: Record<string, unknown>): string {
  const purpose = String(r.purpose ?? "").trim();
  return purpose ? `\nסיבה: ${purpose}` : "";
}

function buildPush(
  table: Table,
  r: Record<string, unknown>,
  actor: string,
): { body: string; screen: string } {
  switch (table) {
    case "shopping_items":
      return { body: `${actor} הוסיף/ה לקניות: ${r.name ?? ""}${r.quantity ? ` (${r.quantity})` : ""}`, screen: "shopping" };
    case "car_reservations":
      return { body: `${actor} שריינ/ה את הרכב: ${fmtDate(r.starts_at)} עד ${fmtDate(r.ends_at)}${purposeLine(r)}`, screen: "car" };
    case "car_recurring_rules":
      return { body: `${actor} שריינ/ה את הרכב בקביעות: ${fmtRecurring(r)}${purposeLine(r)}`, screen: "car" };
    case "announcements":
      return { body: `${actor} פרסם/ה מודעה: ${r.title ?? ""}`, screen: "announcements" };
    case "issues":
      return { body: `${actor} דיווח/ה על תקלה: ${r.title ?? ""}`, screen: "issues" };
  }
}

interface PushOptions {
  /** ערוץ Android (ברירת מחדל: default). "urgent" מוגדר באפליקציה עם צליל והתראה בולטת. */
  channelId?: string;
}

async function sendPush(
  supabase: Supa,
  tokens: string[],
  title: string,
  body: string,
  screen: string,
  opts: PushOptions = {},
): Promise<{ sent: number; removed: number }> {
  let sent = 0;
  const dead: string[] = [];
  for (let i = 0; i < tokens.length; i += 100) {
    const batch = tokens.slice(i, i + 100);
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(batch.map((to) => ({
        to, title, body, sound: "default", channelId: opts.channelId ?? "default", priority: "high", data: { screen },
      }))),
    });
    if (!res.ok) {
      console.error(`expo push ${res.status}: ${await res.text()}`);
      continue;
    }
    const { data } = await res.json() as { data: { status: string; details?: { error?: string } }[] };
    data.forEach((t, idx) => {
      if (t.status === "ok") sent++;
      else if (t.details?.error === "DeviceNotRegistered") dead.push(batch[idx]);
      else console.error("expo push ticket error", JSON.stringify(t));
    });
  }
  if (dead.length) await supabase.from("push_tokens").delete().in("token", dead);
  return { sent, removed: dead.length };
}

// כתובת ליצירת קשר שנדרשת בתקן VAPID (שירות ההתראות של Apple דוחה כתובת לא תקינה)
const VAPID_SUBJECT = "https://homemanagment-rose.vercel.app";

/** מפתחות השרת להתראות דפדפן. נוצרים פעם אחת ונשמרים בטבלה שרק service_role קורא. */
async function loadVapidKeys(supabase: Supa): Promise<VapidKeys> {
  const read = async (): Promise<VapidKeys | null> => {
    const { data, error } = await supabase.from("web_push_keys").select("public_key, private_jwk").maybeSingle();
    if (error) throw new Error(`web_push_keys: ${error.message}`);
    return data ? { publicKey: data.public_key as string, privateJwk: data.private_jwk as JsonWebKey } : null;
  };
  const existing = await read();
  if (existing) return existing;
  const fresh = await generateVapidKeys();
  // אם שתי בקשות יצרו במקביל, רק הראשונה נשמרת, ולכן קוראים שוב
  await supabase.from("web_push_keys").insert({ public_key: fresh.publicKey, private_jwk: fresh.privateJwk });
  const saved = await read();
  if (!saved) throw new Error("web_push_keys: not saved");
  return saved;
}

/** התראות דפדפן. כשל כאן לא משפיע על ההתראות של אנדרואיד. */
async function sendWeb(
  supabase: Supa,
  userIds: string[],
  title: string,
  body: string,
  screen: string,
): Promise<{ sent: number; removed: number }> {
  try {
    const { data, error } = await supabase
      .from("web_push_subscriptions").select("endpoint, p256dh, auth").in("user_id", userIds);
    if (error) throw new Error(error.message);
    const subs = (data ?? []) as WebPushSubscription[];
    if (!subs.length) return { sent: 0, removed: 0 };
    const vapid = await loadVapidKeys(supabase);
    // הגודל המרבי של הודעה הוא כ-4KB, ולכן מקצרים טקסט ארוך
    const payload = JSON.stringify({ title: title.slice(0, 200), body: body.slice(0, 1000), screen });
    const results = await Promise.all(subs.map((s) => sendWebPush(s, payload, vapid, VAPID_SUBJECT)));
    const gone = subs.filter((_, i) => results[i] === "gone").map((s) => s.endpoint);
    for (const endpoint of gone) await supabase.from("web_push_subscriptions").delete().eq("endpoint", endpoint);
    return { sent: results.filter((r) => r === "ok").length, removed: gone.length };
  } catch (e) {
    console.error(`web push: ${e}`);
    return { sent: 0, removed: 0 };
  }
}

/** שולח התראה לכל המכשירים של המשתמשים: אפליקציית אנדרואיד (Expo) ודפדפן (Web Push). */
async function notifyUsers(
  supabase: Supa,
  userIds: string[],
  title: string,
  body: string,
  screen: string,
  opts: PushOptions = {},
): Promise<{ push: number; pushRemoved: number; web: number; webRemoved: number }> {
  const app = async () => {
    const { data: tokenRows } = await supabase.from("push_tokens").select("token").in("user_id", userIds);
    const tokens = (tokenRows ?? []).map((t) => t.token as string);
    return tokens.length ? await sendPush(supabase, tokens, title, body, screen, opts) : { sent: 0, removed: 0 };
  };
  const [a, w] = await Promise.all([app(), sendWeb(supabase, userIds, title, body, screen)]);
  return { push: a.sent, pushRemoved: a.removed, web: w.sent, webRemoved: w.removed };
}

function renderHtml(house: string, headline: string, rows: string): string {
  return `<!doctype html>
<html lang="he" dir="rtl">
<body style="margin:0;padding:16px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;direction:rtl;text-align:right">
  <div dir="rtl" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:20px;direction:rtl;text-align:right">
    <div style="color:#6b7280;font-size:13px">${esc(house)}</div>
    <h2 style="margin:6px 0 14px;font-size:18px;color:#111827">${esc(headline)}</h2>
    <table dir="rtl" style="border-collapse:collapse;font-size:15px;color:#111827">${rows}</table>
    <p style="margin:18px 0 0;color:#9ca3af;font-size:12px">התראה אוטומטית מאפליקציית הבית המשותף.</p>
  </div>
</body>
</html>`;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

type Supa = ReturnType<typeof createClient>;

// העדפות התראות: מדלגים רק על מי שכיבה במפורש (false); חסר = מקבל
async function filterByPrefs(supabase: Supa, ids: string[], key: string): Promise<string[]> {
  if (ids.length === 0) return ids;
  const { data: prefRows } = await supabase.from("profiles").select("id, notify_prefs").in("id", ids);
  const off = new Set(
    (prefRows ?? [])
      .filter((p) => (p.notify_prefs as Record<string, unknown> | null)?.[key] === false)
      .map((p) => p.id as string),
  );
  return ids.filter((id) => !off.has(id));
}

// UPDATE על issues (Push בלבד, בלי מייל). הפועל = record.updated_by (נקבע ע"י טריגר ב-0010).
//  סגירה / "בטיפול": מקבל היוצר (created_by). הקצאה לאחראי חדש (לא null): מקבל האחראי החדש.
//  עדכון אחד יכול להפעיל שתי הודעות לאנשים שונים. אם אותו אדם היה מקבל שתיים (היוצר הוא גם
//  האחראי החדש) — נשלחת הודעה אחת: הודעת ההקצאה, אלא אם התקלה נסגרה (אז "נסגרה" חשובה יותר).
//  לעולם לא מתריעים לפועל עצמו; מכבדים notify_prefs.issues === false.
async function handleIssueUpdate(supabase: Supa, payload: WebhookPayload): Promise<Response> {
  const rec = payload.record;
  const old = payload.old_record;
  if (!rec || !old) return json({ skipped: "no_old_record" });
  const houseId = String(rec.house_id ?? "");
  if (!houseId) return json({ skipped: "no_house" });

  const actorId = rec.updated_by ? String(rec.updated_by) : "";
  const title = String(rec.title ?? "");
  const messages = new Map<string, string>(); // userId -> body

  const creator = rec.created_by ? String(rec.created_by) : "";
  if (old.status !== rec.status && creator) {
    if (rec.status === "closed") messages.set(creator, `התקלה "${title}" נסגרה`);
    else if (rec.status === "in_progress") messages.set(creator, `התקלה "${title}" בטיפול`);
  }
  const newAssignee = rec.assignee_id ? String(rec.assignee_id) : "";
  if (newAssignee && old.assignee_id !== rec.assignee_id) {
    const existing = messages.get(newAssignee);
    if (!(existing && rec.status === "closed")) {
      messages.set(newAssignee, `הוקצתה לך תקלה: ${title}`);
    }
  }
  if (actorId) messages.delete(actorId);
  if (messages.size === 0) return json({ skipped: "nothing_to_notify" });

  // רק חברי הבית הנוכחיים, ורק מי שלא כיבה התראות תקלות
  const { data: members, error: mErr } = await supabase
    .from("house_members").select("user_id").eq("house_id", houseId).in("user_id", [...messages.keys()]);
  if (mErr) return json({ error: mErr.message }, 500);
  const allowed = new Set(
    await filterByPrefs(supabase, (members ?? []).map((m) => m.user_id as string), PREF_KEY.issues),
  );
  if (allowed.size === 0) return json({ push: 0, email: 0 });

  const { data: house } = await supabase.from("houses").select("name").eq("id", houseId).maybeSingle();
  const houseName = house?.name ?? "הבית";

  const total = { push: 0, pushRemoved: 0, web: 0, webRemoved: 0 };
  for (const [userId, body] of messages) {
    if (!allowed.has(userId)) continue;
    const r = await notifyUsers(supabase, [userId], houseName, body, "issues");
    total.push += r.push;
    total.pushRemoved += r.pushRemoved;
    total.web += r.web;
    total.webRemoved += r.webRemoved;
  }
  return json({ ...total, email: 0 });
}

// הודעה "שקטה" (בלי כותרת/גוף): האפליקציה מקבלת אותה ברקע ומפעילה משימה (למשל ביטול תזכורת מתוזמנת).
// מחזיר כמה נשלחו; טוקנים לא תקפים נמחקים.
async function sendData(supabase: Supa, tokens: string[], data: Record<string, unknown>): Promise<number> {
  let sent = 0;
  const dead: string[] = [];
  for (let i = 0; i < tokens.length; i += 100) {
    const batch = tokens.slice(i, i + 100);
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(batch.map((to) => ({ to, data, priority: "high", _contentAvailable: true }))),
    });
    if (!res.ok) {
      console.error(`expo data push ${res.status}: ${await res.text()}`);
      continue;
    }
    const { data: tickets } = await res.json() as { data: { status: string; details?: { error?: string } }[] };
    tickets.forEach((t, idx) => {
      if (t.status === "ok") sent++;
      else if (t.details?.error === "DeviceNotRegistered") dead.push(batch[idx]);
    });
  }
  if (dead.length) await supabase.from("push_tokens").delete().in("token", dead);
  return sent;
}

// הודעה שקטה שמרעננת את הווידג'טים בטלפונים של כל חברי הבית (כולל המבצע), גם כשהאפליקציה סגורה.
async function refreshWidgetsForHouse(supabase: Supa, houseId: string): Promise<number> {
  const { data: members } = await supabase.from("house_members").select("user_id").eq("house_id", houseId);
  const ids = (members ?? []).map((m) => m.user_id as string);
  if (!ids.length) return 0;
  const { data: tokenRows } = await supabase.from("push_tokens").select("token").in("user_id", ids);
  const tokens = (tokenRows ?? []).map((t) => t.token as string);
  if (!tokens.length) return 0;
  return await sendData(supabase, tokens, { action: "refresh-widgets" });
}

// DELETE על announcements / car_reservations: הודעה שקטה לכל חברי הבית לביטול התזכורת המקומית של הפריט.
async function handleDeleteForReminders(supabase: Supa, payload: WebhookPayload): Promise<Response> {
  const old = payload.old_record;
  if (!old) return json({ skipped: "no_old_record" });
  const houseId = String(old.house_id ?? "");
  const id = String(old.id ?? "");
  if (!houseId || !id) return json({ skipped: "no_house" });
  const prefix = payload.table === "announcements" ? "reminder:event:" : "reminder:car:";
  const { data: members } = await supabase.from("house_members").select("user_id").eq("house_id", houseId);
  const ids = (members ?? []).map((m) => m.user_id as string);
  if (!ids.length) return json({ cancel: 0 });
  const { data: tokenRows } = await supabase.from("push_tokens").select("token").in("user_id", ids);
  const tokens = (tokenRows ?? []).map((t) => t.token as string);
  if (!tokens.length) return json({ cancel: 0 });
  const sent = await sendData(supabase, tokens, { action: "cancel-reminders", ids: [prefix + id] });
  return json({ cancel: sent });
}

// UPDATE על announcements כשתאריך האירוע השתנה: Push לשאר חברי הבית (הפועל = updated_by, נקבע בטריגר).
async function handleAnnouncementUpdate(supabase: Supa, payload: WebhookPayload): Promise<Response> {
  const rec = payload.record;
  const old = payload.old_record;
  if (!rec || !old) return json({ skipped: "no_old_record" });
  if (!rec.event_date || rec.event_date === old.event_date) return json({ skipped: "no_new_event_date" });
  const houseId = String(rec.house_id ?? "");
  if (!houseId) return json({ skipped: "no_house" });
  const actorId = rec.updated_by ? String(rec.updated_by) : "";

  const [{ data: house }, { data: members, error: mErr }] = await Promise.all([
    supabase.from("houses").select("name").eq("id", houseId).maybeSingle(),
    supabase.from("house_members").select("user_id").eq("house_id", houseId),
  ]);
  if (mErr) return json({ error: mErr.message }, 500);
  let recipientIds = (members ?? []).map((m) => m.user_id as string).filter((id) => id !== actorId);
  recipientIds = await filterByPrefs(supabase, recipientIds, PREF_KEY.announcements);
  if (!recipientIds.length) return json({ push: 0 });
  const r = await notifyUsers(
    supabase, recipientIds, house?.name ?? "הבית",
    `האירוע "${String(rec.title ?? "")}" עודכן: ${fmtDate(rec.event_date)}`, "announcements",
  );
  return json(r);
}

// INSERT על issue_comments: Push ליוצר התקלה, לאחראי ולמי שהגיב קודם (חוץ מהמגיב). מכבד notify_prefs.issues.
async function handleIssueComment(supabase: Supa, payload: WebhookPayload): Promise<Response> {
  const rec = payload.record;
  if (!rec) return json({ skipped: "no_record" });
  const houseId = String(rec.house_id ?? "");
  const issueId = String(rec.issue_id ?? "");
  const authorId = String(rec.author_id ?? "");
  if (!houseId || !issueId) return json({ skipped: "no_house" });

  const [{ data: issue }, { data: prior }, { data: author }, { data: house }] = await Promise.all([
    supabase.from("issues").select("title, created_by, assignee_id").eq("id", issueId).maybeSingle(),
    supabase.from("issue_comments").select("author_id").eq("issue_id", issueId),
    supabase.from("profiles").select("full_name").eq("id", authorId).maybeSingle(),
    supabase.from("houses").select("name").eq("id", houseId).maybeSingle(),
  ]);
  if (!issue) return json({ skipped: "no_issue" });

  const wanted = new Set<string>();
  if (issue.created_by) wanted.add(String(issue.created_by));
  if (issue.assignee_id) wanted.add(String(issue.assignee_id));
  for (const p of prior ?? []) wanted.add(String(p.author_id));
  wanted.delete(authorId);

  // רק חברי הבית הנוכחיים שלא כיבו התראות תקלות
  const { data: members } = await supabase
    .from("house_members").select("user_id").eq("house_id", houseId).in("user_id", [...wanted]);
  const recipients = await filterByPrefs(supabase, (members ?? []).map((m) => m.user_id as string), PREF_KEY.issues);
  if (!recipients.length) return json({ push: 0 });

  const name = author?.full_name?.trim() || "דייר";
  const text = String(rec.body ?? "").trim();
  const short = text.length > 90 ? `${text.slice(0, 90)}…` : text;
  const r = await notifyUsers(
    supabase, recipients, house?.name ?? "הבית",
    `${name} הגיב/ה על "${String(issue.title ?? "")}": ${short}`, "issues",
  );
  return json(r);
}

// פריט שסומן "נקנה" ע"י מי שלא הוסיף אותו (או ביטול סימון כזה): מחכים BOUGHT_BATCH_MS, ואז
//  claim_bought_notification אוספת את כל הפריטים של אותו מבקש שאותו קונה סימן ומסמנת אותם כמדווחים.
//  אם בינתיים נקנה עוד פריט באותה קבוצה, היא מחזירה כלום וההתראה יוצאת מהקריאה של הפריט האחרון
//  (התראה אחת על כמה פריטים). ביטול "נקנה" לפני השליחה מוציא את הפריט מההתראה.
//  מקבל רק המבקש, אם הוא עדיין בבית ולא כיבה shopping_bought.
async function handleBought(supabase: Supa, c: BoughtCheck): Promise<void> {
  await new Promise((r) => setTimeout(r, BOUGHT_BATCH_MS));
  const { data, error } = await supabase.rpc("claim_bought_notification", {
    p_house: c.house, p_added_by: c.addedBy, p_bought_by: c.boughtBy, p_since: c.since,
  });
  if (error) throw new Error(`claim_bought_notification: ${error.message}`);
  const items = (data as { items: string[] | null }[] | null)?.[0]?.items ?? [];
  if (!items.length) return;

  const [{ data: member }, { data: buyer }, { data: house }] = await Promise.all([
    supabase.from("house_members").select("user_id")
      .eq("house_id", c.house).eq("user_id", c.addedBy).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", c.boughtBy).maybeSingle(),
    supabase.from("houses").select("name").eq("id", c.house).maybeSingle(),
  ]);
  if (!member) return;
  const recipients = await filterByPrefs(supabase, [c.addedBy], "shopping_bought");
  if (!recipients.length) return;
  const r = await notifyUsers(
    supabase, recipients, house?.name ?? "הבית",
    buildBoughtBody(String(buyer?.full_name ?? ""), items), "shopping",
  );
  console.log(`bought: ${items.length} items -> push ${r.push}, web ${r.web}`);
}

// opt-in: מקבלים רק מי שהפעיל במפורש (=== true); חסר = כבוי
async function filterOptIn(supabase: Supa, ids: string[], key: string): Promise<string[]> {
  if (ids.length === 0) return ids;
  const { data: prefRows } = await supabase.from("profiles").select("id, notify_prefs").in("id", ids);
  const on = new Set(
    (prefRows ?? [])
      .filter((p) => (p.notify_prefs as Record<string, unknown> | null)?.[key] === true)
      .map((p) => p.id as string),
  );
  return ids.filter((id) => on.has(id));
}

const PRESENCE_FLAP_MS = 5 * 60 * 1000;

// UPDATE על house_members (Push בלבד): "<שם> הגיע/ה הביתה" / "<שם> יצא/ה מהבית" לשאר חברי הבית.
//  רק כש-presence החדש הוא home/away ושונה מהקודם ('soon'/null מתעלמים).
//  נגד הבהוב: מדלגים אם הקודם היה home/away ועברו פחות מ-5 דקות מ-old_record.presence_updated_at.
//  נמענים: חברים אחרים עם push token ו-notify_prefs.presence_events === true (opt-in; חסר = כבוי).
//  מדלגים לגמרי אם notify_prefs.share_presence === false אצל הפועל (חסר = משתף).
// שינוי נוכחות: קודם מרעננים ווידג'טים (תמיד, גם בריצוד או כשההתראה כבויה), ואז שולחים התראה לפי ההעדפות.
async function handlePresenceUpdate(supabase: Supa, payload: WebhookPayload): Promise<Response> {
  const rec = payload.record;
  const old = payload.old_record;
  let widgets = 0;
  if (rec && old && (rec.presence !== old.presence || rec.presence_eta !== old.presence_eta)) {
    try { widgets = await refreshWidgetsForHouse(supabase, String(rec.house_id ?? "")); } catch (e) { console.error(`widget refresh: ${e}`); }
  }
  const res = await handlePresencePush(supabase, payload);
  if (!widgets) return res;
  const body = await res.clone().json().catch(() => ({}));
  return json({ ...body, widgets }, res.status);
}

async function handlePresencePush(supabase: Supa, payload: WebhookPayload): Promise<Response> {
  const rec = payload.record;
  const old = payload.old_record;
  if (!rec || !old) return json({ skipped: "no_old_record" });
  const next = rec.presence;
  const prev = old.presence;
  if (next !== "home" && next !== "away") return json({ skipped: "presence_not_home_away" });
  if (next === prev) return json({ skipped: "presence_unchanged" });
  if (prev === "home" || prev === "away") {
    const t1 = Date.parse(String(rec.presence_updated_at ?? ""));
    const t0 = Date.parse(String(old.presence_updated_at ?? ""));
    if (!isNaN(t1) && !isNaN(t0) && t1 - t0 < PRESENCE_FLAP_MS) return json({ skipped: "flapping" });
  }
  const houseId = String(rec.house_id ?? "");
  const actorId = String(rec.user_id ?? "");
  if (!houseId || !actorId) return json({ skipped: "no_house" });

  const [{ data: actorProfile }, { data: members, error: mErr }, { data: house }] = await Promise.all([
    supabase.from("profiles").select("full_name, notify_prefs").eq("id", actorId).maybeSingle(),
    supabase.from("house_members").select("user_id").eq("house_id", houseId),
    supabase.from("houses").select("name").eq("id", houseId).maybeSingle(),
  ]);
  if (mErr) return json({ error: mErr.message }, 500);
  if ((actorProfile?.notify_prefs as Record<string, unknown> | null)?.share_presence === false) {
    return json({ skipped: "presence_not_shared" });
  }

  let recipientIds = (members ?? []).map((m) => m.user_id as string).filter((id) => id !== actorId);
  recipientIds = await filterOptIn(supabase, recipientIds, "presence_events");
  if (recipientIds.length === 0) return json({ push: 0, email: 0 });

  const fullName = actorProfile?.full_name?.trim() || "";
  const name = fullName.split(/\s+/)[0] || "דייר";
  const body = next === "home" ? `${name} הגיע/ה הביתה` : `${name} יצא/ה מהבית`;
  const r = await notifyUsers(supabase, recipientIds, house?.name ?? "הבית", body, "home");
  return json({ ...r, email: 0 });
}

Deno.serve(async (req) => {
  // המפתח הציבורי להתראות דפדפן: האתר צריך אותו כדי להירשם (הוא לא סודי)
  if (req.method === "GET") {
    const cors = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };
    try {
      const { publicKey } = await loadVapidKeys(createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      ));
      return new Response(JSON.stringify({ publicKey }), { headers: cors });
    } catch (e) {
      console.error(`${e}`);
      return new Response(JSON.stringify({ error: "unavailable" }), { status: 500, headers: cors });
    }
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const expected = Deno.env.get("WEBHOOK_SECRET");
  const provided = req.headers.get("x-webhook-secret") ?? "";
  if (!expected || !timingSafeEqual(provided, expected)) {
    return json({ error: "unauthorized" }, 401);
  }

  let payload: WebhookPayload;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }

  if (payload.type === "UPDATE" && payload.table === "issues") {
    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    return await handleIssueUpdate(sb, payload);
  }
  if ((payload.type === "UPDATE" || payload.type === "DELETE") && payload.table === "shopping_items") {
    // סימון "נקנה", עריכה או מחיקה של פריט: מרעננים ווידג'טים; "נקנה" ע"י מישהו אחר גם מתזמן התראה למי שהוסיף
    const houseId = String((payload.record ?? payload.old_record)?.house_id ?? "");
    if (!houseId) return json({ skipped: "no_house" });
    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const widgets = await refreshWidgetsForHouse(sb, houseId);
    // מישהו אחר סימן "נקנה": אחרי המתנה קצרה, התראה אחת למי שהוסיף (ראו handleBought)
    const check = payload.type === "UPDATE" ? boughtCheck(payload.record, payload.old_record) : null;
    if (check) {
      const task = handleBought(sb, check).catch((e) => console.error(`bought: ${e}`));
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(task);
      else await task;
      return json({ widgets, bought: "scheduled" });
    }
    return json({ widgets });
  }
  if (payload.type === "UPDATE" && payload.table === "house_members") {
    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    return await handlePresenceUpdate(sb, payload);
  }
  const service = () => createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  if (payload.type === "DELETE" && (payload.table === "announcements" || payload.table === "car_reservations")) {
    return await handleDeleteForReminders(service(), payload);
  }
  if (payload.type === "UPDATE" && payload.table === "announcements") {
    return await handleAnnouncementUpdate(service(), payload);
  }
  if (payload.type === "INSERT" && payload.table === "issue_comments") {
    return await handleIssueComment(service(), payload);
  }
  if (payload.type !== "INSERT") return json({ skipped: "not_insert" });
  const table = payload.table as Table;
  if (!(table in ACTOR_COLUMN) || !payload.record) return json({ skipped: "unsupported_table" });

  const record = payload.record;
  const houseId = String(record.house_id ?? "");
  const actorId = String(record[ACTOR_COLUMN[table]] ?? "");
  if (!houseId) return json({ skipped: "no_house" });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  if (table === "shopping_items") {
    try { await refreshWidgetsForHouse(supabase, houseId); } catch (e) { console.error(`widget refresh: ${e}`); }
  }

  const [{ data: house }, { data: members, error: mErr }, { data: actorProfile }] = await Promise.all([
    supabase.from("houses").select("name").eq("id", houseId).maybeSingle(),
    supabase.from("house_members").select("user_id").eq("house_id", houseId),
    supabase.from("profiles").select("full_name").eq("id", actorId).maybeSingle(),
  ]);
  if (mErr) return json({ error: mErr.message }, 500);

  let recipientIds = (members ?? []).map((m) => m.user_id as string).filter((id) => id !== actorId);
  recipientIds = await filterByPrefs(supabase, recipientIds, PREF_KEY[table]);
  if (recipientIds.length === 0) return json({ push: 0, email: 0 });

  const houseName = house?.name ?? "הבית";
  const actorName = actorProfile?.full_name?.trim() || "דייר";

  // --- Push (תמיד) ---
  const push = buildPush(table, record, actorName);
  // תקלה דחופה: כותרת בולטת וערוץ "urgent" (צליל והתראה חזקים יותר)
  const urgent = table === "issues" && record.urgency === "urgent";
  const pushResult = await notifyUsers(
    supabase, recipientIds, urgent ? `🚨 תקלה דחופה · ${houseName}` : houseName, push.body, push.screen,
    urgent ? { channelId: "urgent" } : {},
  );

  // --- מייל (רק אם הוגדר Resend) ---
  let emailSent = 0;
  let emailFailed = 0;
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("MAIL_FROM");
  if (resendKey && from) {
    const emails = (await Promise.all(
      recipientIds.map(async (id) => {
        const { data } = await supabase.auth.admin.getUserById(id);
        return data?.user?.email ?? null;
      }),
    )).filter((e): e is string => !!e);

    const { subject, headline, rows } = buildMessage(table, record, actorName, houseName);
    const html = renderHtml(houseName, headline, rows);

    // מייל נפרד לכל נמען, כדי לא לחשוף כתובות זה לזה
    const results = await Promise.allSettled(emails.map(async (to) => {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, html }),
      });
      if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
    }));
    const failed = results.filter((r) => r.status === "rejected");
    failed.forEach((f) => console.error((f as PromiseRejectedResult).reason));
    emailSent = results.length - failed.length;
    emailFailed = failed.length;
  }

  return json({ ...pushResult, email: emailSent, emailFailed });
});
