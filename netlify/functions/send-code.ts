// يرسل رمز دخول العميل برسالة SMS عبر «تقنيات» (Taqnyat). الرمز يولَّد ويُحدّ تكراره في قاعدة البيانات.
// متغيرات الخادم: TAQNYAT_TOKEN و TAQNYAT_SENDER (اسم المرسل المعتمد).
import { HttpError, handle, json, requireStaff, serviceClient } from '../lib/server';

export default handle(async (req) => {
  const body = await req.json().catch(() => ({}));
  const { TAQNYAT_TOKEN, TAQNYAT_SENDER } = process.env;
  const configured = !!TAQNYAT_TOKEN && !!TAQNYAT_SENDER;
  const sb = serviceClient();
  if (body.check) {
    await requireStaff(req, sb, ['owner']);
    return json(200, { configured });
  }
  if (!configured) throw new HttpError(500, 'SMS');

  const mode = await sb.rpc('login_mode');
  if (mode.data !== 'sms') throw new HttpError(400, 'SMS');
  const { data, error } = await sb.rpc('issue_login_code', { p_phone: String(body.phone ?? '') });
  if (error) throw new HttpError(400, error.message);

  const res = await fetch('https://api.taqnyat.sa/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + TAQNYAT_TOKEN },
    body: JSON.stringify({ recipients: [String(data.phone).replace('+', '')], sender: TAQNYAT_SENDER, body: `رمز الدخول إلى بن 249: ${data.code}\nصالح 10 دقائق.` }),
  });
  if (!res.ok) {
    console.error('taqnyat', res.status, (await res.text()).slice(0, 300));
    throw new HttpError(502, 'SMS');
  }
  return json(200, { ok: true });
});
