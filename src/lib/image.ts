import { OrderError } from './pricing';

/** يقص الصورة من المنتصف بالنسبة المطلوبة (مربعة ما لم تُحدَّد) ويصغّرها، لتفتح القائمة بسرعة على شبكة الجوال */
export async function shrinkImage(file: File, ratio = 1, max = 800): Promise<{ mime: string; data: string }> {
  const bmp = await createImageBitmap(file).catch(() => { throw new OrderError('BAD_IMAGE'); });
  const w = Math.min(bmp.width, bmp.height * ratio), h = w / ratio;
  const out = Math.round(Math.min(max, w)), tall = Math.round(out / ratio);
  const c = document.createElement('canvas');
  c.width = out;
  c.height = tall;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, out, tall);
  g.drawImage(bmp, (bmp.width - w) / 2, (bmp.height - h) / 2, w, h, 0, 0, out, tall);
  bmp.close();
  for (const q of [0.82, 0.65, 0.45]) {
    // سفاري لا ينتج webp فيعيد png، ونطلب منه jpeg
    let url = c.toDataURL('image/webp', q);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', q);
    const [head, data] = url.split(',');
    if (data.length <= 600000) return { mime: head.slice(5, head.indexOf(';')), data };
  }
  throw new OrderError('BAD_IMAGE');
}
