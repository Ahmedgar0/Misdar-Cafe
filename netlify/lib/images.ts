// صور الأصناف: تُقرأ من قاعدة البيانات وتُحفظ في متصفح العميل. الرابط يحمل رقم النسخة فيتغير مع كل صورة جديدة.
import { serviceClient } from './server';

/** صورة صنف برقمه، أو صورة المقهى حين يكون id هو cafe */
export async function itemImage(id: string): Promise<Response> {
  const miss = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  try {
    const { data, error } = await (id === 'cafe' ? serviceClient().rpc('get_site_image') : serviceClient().rpc('get_item_image', { p_id: id }));
    if (error) return miss(502);
    if (!data) return miss(404);
    const bytes = Uint8Array.from(atob(data.data as string), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'content-type': data.mime as string, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
  } catch {
    return miss(500);
  }
}
