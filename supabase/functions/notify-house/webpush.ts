// Web Push (התראות בדפדפן) עם WebCrypto בלבד, בלי תלויות:
//  - הצפנת התוכן: RFC 8291 + RFC 8188 (aes128gcm)
//  - זיהוי השרת: VAPID, RFC 8292 (JWT חתום ב-ES256)
// נבדק מול הדוגמה הרשמית של RFC 8291 ב-src/features/notifications/webpush.test.ts

type Bytes = Uint8Array<ArrayBuffer>;

export interface WebPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidKeys {
  publicKey: string;
  privateJwk: JsonWebKey;
}

const RECORD_SIZE = 4096;
const TTL_SECONDS = 24 * 60 * 60;
const P256 = { name: "ECDH", namedCurve: "P-256" };

const utf8 = (s: string): Bytes => new Uint8Array(new TextEncoder().encode(s));

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(text: string): Bytes {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** מצפין הודעה למנוי. `fixed` משמש רק לבדיקה מול הדוגמה של ה-RFC; בשימוש רגיל המפתח וה-salt אקראיים. */
export async function encryptPayload(
  payload: string,
  sub: Pick<WebPushSubscription, "p256dh" | "auth">,
  fixed?: { keys: CryptoKeyPair; salt: Bytes },
): Promise<Bytes> {
  const clientPublic = b64urlDecode(sub.p256dh);
  const authSecret = b64urlDecode(sub.auth);
  const keys = fixed?.keys ?? await crypto.subtle.generateKey(P256, true, ["deriveBits"]) as CryptoKeyPair;
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));

  const clientKey = await crypto.subtle.importKey("raw", clientPublic, P256, false, []);
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: clientKey }, keys.privateKey, 256),
  );
  const serverPublic = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));

  const ikm = await hkdf(authSecret, shared, concat(utf8("WebPush: info\0"), clientPublic, serverPublic), 32);
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // 0x02 = סוף הרשומה האחרונה (והיחידה)
  const plain = concat(utf8(payload), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, plain));

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, RECORD_SIZE);
  return concat(salt, recordSize, new Uint8Array([serverPublic.length]), serverPublic, cipher);
}

export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  ) as CryptoKeyPair;
  return {
    publicKey: b64urlEncode(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey),
  };
}

export async function vapidHeader(endpoint: string, vapid: VapidKeys, subject: string): Promise<string> {
  const part = (v: unknown) => b64urlEncode(utf8(JSON.stringify(v)));
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp, sub: subject })}`;
  const key = await crypto.subtle.importKey(
    "jwk", vapid.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(unsigned));
  return `vapid t=${unsigned}.${b64urlEncode(new Uint8Array(signature))}, k=${vapid.publicKey}`;
}

/** שולח הודעה אחת. "gone" = המנוי בוטל וצריך למחוק אותו. */
export async function sendWebPush(
  sub: WebPushSubscription,
  payload: string,
  vapid: VapidKeys,
  subject: string,
): Promise<"ok" | "gone" | "failed"> {
  try {
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: await vapidHeader(sub.endpoint, vapid, subject),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(TTL_SECONDS),
        Urgency: "high",
      },
      body: await encryptPayload(payload, sub),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    if (res.ok) return "ok";
    if (res.status === 404 || res.status === 410) return "gone";
    console.error(`web push ${new URL(sub.endpoint).host} ${res.status}: ${text.slice(0, 200)}`);
    return "failed";
  } catch (e) {
    console.error(`web push: ${e}`);
    return "failed";
  }
}
