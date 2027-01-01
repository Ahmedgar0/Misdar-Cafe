import { expect, it } from 'vitest';
import { pushEndpoint, vapid } from './lib/webpush';

const raw = (s: string) => Uint8Array.from(Buffer.from(s, 'base64url'));

it('توقيع VAPID صحيح ويخص خدمة الإشعارات وحدها', async () => {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const pub = Buffer.from(await crypto.subtle.exportKey('raw', k.publicKey) as ArrayBuffer).toString('base64url');
  const h = await vapid({ public_key: pub, private_jwk: await crypto.subtle.exportKey('jwk', k.privateKey) }, 'https://fcm.googleapis.com/fcm/send/abc', 1_800_000_000_000);
  const [, t, key] = /^vapid t=(\S+), k=(\S+)$/.exec(h)!;
  const [a, b, sig] = t.split('.');
  expect(JSON.parse(Buffer.from(b, 'base64url').toString())).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_800_043_200, sub: 'mailto:bunn249cafe@gmail.com' });
  expect(raw(key).length).toBe(65);
  const pk = await crypto.subtle.importKey('raw', raw(key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pk, raw(sig), new TextEncoder().encode(a + '.' + b))).toBe(true);
});

it('لا يُقبل إلا عنوان خدمة إشعارات معروفة', () => {
  expect(pushEndpoint('https://web.push.apple.com/QOx')).toBeTruthy();
  for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.com/', 'https://fcm.googleapis.com:8443/', 'https://a@fcm.googleapis.com/', '', null]) expect(pushEndpoint(bad)).toBeNull();
});
