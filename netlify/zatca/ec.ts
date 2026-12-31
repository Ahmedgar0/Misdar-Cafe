// توقيع ECDSA على منحنى secp256k1 الذي تشترطه الهيئة، بمكتبة جافاسكربت خالصة:
// محرك Cloudflare Workers لا يدعم هذا المنحنى في node:crypto. المفتاح يُحفظ بصيغة SEC1 PEM نفسها.
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { bitString, children, ctx, int, octet, oid, read, seq } from './der';

const CURVE = '1.3.132.0.10';

export function generateKey(): string {
  const { secretKey, publicKey } = secp256k1.keygen();
  const der = seq(int(1), octet(Buffer.from(secretKey)), ctx(0, oid(CURVE)),
    ctx(1, bitString(Buffer.from(secp256k1.Point.fromBytes(publicKey).toBytes(false)))));
  return `-----BEGIN EC PRIVATE KEY-----\n${der.toString('base64').replace(/.{64}/g, '$&\n').replace(/\n$/, '')}\n-----END EC PRIVATE KEY-----\n`;
}

function secret(pem: string): Uint8Array {
  const der = Buffer.from(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), 'base64');
  const key = children(read(der))[1].body;
  return Uint8Array.from(Buffer.concat([Buffer.alloc(32 - key.length), key]));
}

export function publicSpki(pem: string): Buffer {
  return seq(seq(oid('1.2.840.10045.2.1'), oid(CURVE)), bitString(Buffer.from(secp256k1.getPublicKey(secret(pem), false))));
}

/** SHA-256 ثم ECDSA، والناتج بترميز DER */
export const sign = (data: Buffer, pem: string): Buffer =>
  Buffer.from(secp256k1.sign(Uint8Array.from(data), secret(pem), { format: 'der' }));

export function verify(data: Buffer, signature: Buffer, spki: Buffer): boolean {
  const point = children(read(spki))[1].body.subarray(1);
  return secp256k1.verify(Uint8Array.from(signature), Uint8Array.from(data), Uint8Array.from(point), { format: 'der', lowS: false });
}
