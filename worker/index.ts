// نقطة الدخول على Cloudflare Workers: الملفات الثابتة من dist، ودوال الخادم تحت /api، والمهمة المجدولة.
import confirmPayment from '../netlify/functions/confirm-payment';
import sendCode from '../netlify/functions/send-code';
import staffCreate from '../netlify/functions/staff-create';
import zatca from '../netlify/functions/zatca';
import { itemImage } from '../netlify/lib/images';
import { json } from '../netlify/lib/server';
import { syncInvoices } from '../netlify/functions/zatca-cron';

const ROUTES: Record<string, (req: Request) => Promise<Response>> = {
  'confirm-payment': confirmPayment, 'send-code': sendCode, 'staff-create': staffCreate, zatca,
};

interface Env { ASSETS: { fetch(req: Request): Promise<Response> } }

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const img = /^\/img\/([0-9a-f-]{36})$/.exec(new URL(req.url).pathname);
    if (img) return itemImage(img[1]);
    const m = /^\/api\/([a-z-]+)$/.exec(new URL(req.url).pathname);
    if (!m) return env.ASSETS.fetch(req);
    const fn = Object.hasOwn(ROUTES, m[1]) ? ROUTES[m[1]] : null;
    return fn ? fn(req) : json(404, { error: 'NOT_FOUND' });
  },
  async scheduled(_event: unknown, _env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(syncInvoices());
  },
};
