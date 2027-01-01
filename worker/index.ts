// نقطة الدخول على Cloudflare Workers: الملفات الثابتة من dist، ودوال الخادم تحت /api، والمهمة المجدولة.
import confirmPayment from '../netlify/functions/confirm-payment';
import push from '../netlify/functions/push';
import sendCode from '../netlify/functions/send-code';
import staffCreate from '../netlify/functions/staff-create';
import zatca from '../netlify/functions/zatca';
import { itemImage } from '../netlify/lib/images';
import { json, serviceClient } from '../netlify/lib/server';
import { syncInvoices } from '../netlify/functions/zatca-cron';
import { PAGES, SITE } from '../src/lib/seo';

const ROUTES: Record<string, (req: Request) => Promise<Response>> = {
  'confirm-payment': confirmPayment, 'send-code': sendCode, 'staff-create': staffCreate, zatca, push,
};

interface Env { ASSETS: { fetch(req: Request): Promise<Response> } }

// HTMLRewriter من بيئة Cloudflare
interface El { setInnerContent(s: string): void; setAttribute(n: string, v: string): void; append(s: string, o: { html: boolean }): void }
declare const HTMLRewriter: new () => { on(sel: string, h: { element(e: El): void }): InstanceType<typeof HTMLRewriter>; transform(r: Response): Response };

/** الصفحات العامة بعنوانها ووصفها، لمحركات البحث ومعاينات الروابط */
async function page(req: Request, env: Env, path: string): Promise<Response> {
  const p = PAGES[path];
  const id = new URL(req.url).searchParams.get('item') ?? '';
  // رابط صنف مشترك: معاينته في واتساب باسم الصنف وصورته
  const shared = /^[0-9a-f-]{36}$/.test(id) ? await serviceClient().from('items').select('name, description, image_rev').eq('id', id).maybeSingle().then((r) => r.data, () => null) : null;
  const title = shared ? shared.name + ' | بن 249' : p.title;
  const about = shared ? shared.description || 'اطلبه من موقع بن 249.' : p.description;
  const headers = new Headers(req.headers);
  headers.delete('if-none-match');
  const res = await env.ASSETS.fetch(new Request(req, { headers }));
  if (!p || !res.ok || !(res.headers.get('content-type') ?? '').includes('text/html')) return res;
  const out = new Response(res.body, res);
  out.headers.delete('etag');
  const content = (v: string) => ({ element: (e: El) => e.setAttribute('content', v) });
  return new HTMLRewriter()
    .on('title', { element: (e) => e.setInnerContent(title) })
    .on('meta[name="description"]', content(about)).on('meta[property="og:title"]', content(title))
    .on('meta[property="og:image"]', { element: (e) => { if (shared?.image_rev) e.setAttribute('content', `${SITE}/img/${id}?v=${shared.image_rev}`); } })
    .on('meta[property="og:description"]', content(about)).on('meta[property="og:url"]', content(SITE + path + (shared ? '?item=' + id : '')))
    .on('head', { element: (e) => e.append(`<link rel="canonical" href="${SITE + path}">`, { html: true }) })
    .transform(out);
}

/** ملفات البناء أسماؤها تتغير مع كل نسخة فتُحفظ سنة. اسم قديم اختفى يعيد 404 لا صفحة الموقع */
async function asset(req: Request, env: Env): Promise<Response> {
  const res = await env.ASSETS.fetch(req);
  if ((res.headers.get('content-type') ?? '').includes('text/html')) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'public, max-age=31536000, immutable');
  return out;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/assets/')) return asset(req, env);
    if (Object.hasOwn(PAGES, path)) return page(req, env, path);
    const img = /^\/img\/([0-9a-f-]{36}|cafe)$/.exec(new URL(req.url).pathname);
    if (img) return itemImage(img[1]);
    const m = /^\/api\/([a-z-]+)$/.exec(new URL(req.url).pathname);
    if (!m) return env.ASSETS.fetch(req);
    const fn = Object.hasOwn(ROUTES, m[1]) ? ROUTES[m[1]] : null;
    return fn ? fn(req) : json(404, { error: 'NOT_FOUND' });
  },
  async scheduled(_event: unknown, _env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(syncInvoices());
    // هدايا الميلاد تصل البطاقة ولو لم يفتح العميل الموقع، فيجدها الكاشير
    ctx.waitUntil(Promise.resolve(serviceClient().rpc('grant_birthdays')).then(({ error }) => { if (error) console.log('birthdays', error.message); }));
  },
};
