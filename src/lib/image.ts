import { OrderError } from './pricing';

/** يقص الصورة مربعة من المنتصف ويصغّرها إلى 800 بكسل، لتفتح القائمة بسرعة على شبكة الجوال */
export async function shrinkImage(file: File): Promise<{ mime: string; data: string }> {
  const bmp = await createImageBitmap(file).catch(() => { throw new OrderError('BAD_IMAGE'); });
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(800, side);
  const c = document.createElement('canvas');
  c.width = c.height = out;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, out, out);
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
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
