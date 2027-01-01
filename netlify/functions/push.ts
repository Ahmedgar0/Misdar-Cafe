// تنبيه «طلبك جاهز»: العميل يشترك لطلبه برمز جلسته، والموظف يطلق الإشعار بعد أن يعلّم الطلب جاهزاً.
import { HttpError, handle, json, requireStaff, serviceClient } from '../lib/server';
import { pushEndpoint, pushKeys, sendPush } from '../lib/webpush';

const UUID = /^[0-9a-f-]{36}$/;

export default handle(async (req) => {
  const sb = serviceClient();
  const p = await req.json().catch(() => ({}));
  if (p.action === 'key') return json(200, { key: (await pushKeys(sb)).public_key });
  if (!UUID.test(String(p.orderId))) throw new HttpError(400, 'NOT_FOUND');

  if (p.action === 'subscribe') {
    const endpoint = pushEndpoint(p.endpoint);
    if (!endpoint || !UUID.test(String(p.token))) throw new HttpError(400, 'PUSH');
    // get_order يرفض الطلب إن لم يكن لصاحب الجلسة
    const { data: order, error } = await sb.rpc('get_order', { p_token: p.token, p_id: p.orderId });
    if (error || !order) throw new HttpError(403, 'NOT_FOUND');
    const { count } = await sb.from('push_subs').select('endpoint', { count: 'exact', head: true }).eq('order_id', p.orderId);
    if ((count ?? 0) >= 4) throw new HttpError(429, 'TOO_MANY');
    const { error: e } = await sb.from('push_subs').upsert({ order_id: p.orderId, endpoint });
    if (e) throw new HttpError(500, 'PUSH');
    return json(200, { ok: true });
  }

  if (p.action === 'ready') {
    await requireStaff(req, sb, ['owner', 'manager', 'cashier', 'barista']);
    const { data: o } = await sb.from('orders').select('status').eq('id', p.orderId).maybeSingle();
    if (o?.status !== 'ready') return json(200, { sent: 0 });
    // تُحذف قبل الإرسال، فضغطتان متتاليتان لا ترسلان إشعارين
    const { data: subs } = await sb.from('push_subs').delete().eq('order_id', p.orderId).select('endpoint');
    if (!subs?.length) return json(200, { sent: 0 });
    const keys = await pushKeys(sb);
    const out = await Promise.allSettled(subs.map((s) => sendPush(keys, s.endpoint as string)));
    return json(200, { sent: out.filter((r) => r.status === 'fulfilled' && r.value < 300).length });
  }
  throw new HttpError(400, 'ACTION');
});
