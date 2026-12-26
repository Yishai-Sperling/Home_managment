/** @jest-environment node */
import { expect, jest, test } from '@jest/globals';
import {
  b64urlDecode, b64urlEncode, encryptPayload, generateVapidKeys, sendWebPush, vapidHeader,
} from '../../../supabase/functions/notify-house/webpush';

// הדוגמה הרשמית: RFC 8291, סעיף 5 ונספח A
const RFC = {
  text: 'When I grow up, I want to be a watermelon',
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  serverPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  serverPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

const sub = { endpoint: 'https://web.push.apple.com/abc', p256dh: RFC.p256dh, auth: RFC.auth };

test('encrypts exactly like the RFC 8291 example', async () => {
  const pub = b64urlDecode(RFC.serverPublic);
  const alg = { name: 'ECDH', namedCurve: 'P-256' };
  const jwk = {
    kty: 'EC', crv: 'P-256', d: RFC.serverPrivate,
    x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)),
  };
  const keys = {
    privateKey: await crypto.subtle.importKey('jwk', jwk, alg, true, ['deriveBits']),
    publicKey: await crypto.subtle.importKey('raw', pub, alg, true, []),
  };
  const out = await encryptPayload(RFC.text, RFC, { keys, salt: b64urlDecode(RFC.salt) });
  expect(b64urlEncode(out)).toBe(RFC.body);
});

test('VAPID header is a valid ES256 token for the push service', async () => {
  const vapid = await generateVapidKeys();
  const header = await vapidHeader(sub.endpoint, vapid, 'https://example.com');
  const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(header)!;
  expect(k).toBe(vapid.publicKey);
  const [h, c, s] = token.split('.');
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(c)));
  expect(claims.aud).toBe('https://web.push.apple.com');
  expect(claims.exp * 1000 - Date.now()).toBeLessThan(24 * 3600 * 1000);
  const key = await crypto.subtle.importKey('raw', b64urlDecode(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const data = new Uint8Array(new TextEncoder().encode(`${h}.${c}`));
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64urlDecode(s), data)).toBe(true);
});

test.each([[201, 'ok'], [410, 'gone'], [404, 'gone'], [500, 'failed'], [403, 'failed']])('status %i -> %s', async (status, expected) => {
  const vapid = await generateVapidKeys();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const spy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status }));
  expect(await sendWebPush(sub, '{}', vapid, 'https://example.com')).toBe(expected);
  spy.mockRestore();
});
