// إشعار ويب بلا محتوى: يوقّعه الخادم بمفتاح VAPID، ونصه ثابت في public/sw.js، فلا تمر بيانات العميل بخدمات الإشعارات.
import type { serviceClient } from './server';

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (o: unknown) => b64(new TextEncoder().encode(JSON.stringify(o)));
const EC = { name: 'ECDSA', namedCurve: 'P-256' } as const;

/** خدمات الإشعارات المعروفة فقط، حتى لا يُستخدم الخادم لمراسلة عنوان يختاره غيرنا */
export function pushEndpoint(raw: unknown): string | null {
  try {
    const u = new URL(String(raw));
    const ok = u.protocol === 'https:' && !u.port && !u.username && String(raw).length <= 1000
      && /^(fcm\.googleapis\.com|jmt17\.google\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/.test(u.hostname);
    return ok ? u.href : null;
  } catch { return null; }
}

export interface PushKeys { public_key: string; private_jwk: JsonWebKey }

/** المفتاح يُولَّد مرة واحدة ويبقى في جدول لا يقرؤه إلا الخادم */
export async function pushKeys(sb: ReturnType<typeof serviceClient>): Promise<PushKeys> {
  const read = async () => (await sb.from('push_keys').select('public_key, private_jwk').eq('id', 1).maybeSingle()).data as PushKeys | null;
  const have = await read();
  if (have) return have;
  const k = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']) as CryptoKeyPair;
  await sb.from('push_keys').upsert({ id: 1, public_key: b64(await crypto.subtle.exportKey('raw', k.publicKey) as ArrayBuffer), private_jwk: await crypto.subtle.exportKey('jwk', k.privateKey) },
    { onConflict: 'id', ignoreDuplicates: true });
  const saved = await read();
  if (!saved) throw new Error('PUSH_KEYS');
  return saved;
}

export async function vapid(keys: PushKeys, endpoint: string, now = Date.now()): Promise<string> {
  const head = text({ typ: 'JWT', alg: 'ES256' }) + '.' + text({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'mailto:bunn249cafe@gmail.com' });
  const key = await crypto.subtle.importKey('jwk', keys.private_jwk, EC, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head));
  return `vapid t=${head}.${b64(sig)}, k=${keys.public_key}`;
}

export async function sendPush(keys: PushKeys, endpoint: string): Promise<number> {
  const res = await fetch(endpoint, { method: 'POST', redirect: 'manual', headers: { authorization: await vapid(keys, endpoint), ttl: '1800', urgency: 'high', 'content-length': '0' } });
  return res.status;
}
