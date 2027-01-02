import { expect, it } from 'vitest';
import { stepsBack } from './history';

it('الرجوع يتخطى الصفحة نفسها والصفحات العابرة', () => {
  expect(stepsBack(['/', '/menu', '/cart'], 2, '/cart')).toBe(-1);
  expect(stepsBack(['/menu', '/cart', '/cart'], 2, '/cart')).toBe(-2);
  expect(stepsBack(['/more', '/login', '/profile'], 2, '/profile')).toBe(-2);
  expect(stepsBack(['/faq'], 0, '/faq')).toBeNull();
  expect(stepsBack(['/t/4', '/menu'], 1, '/menu')).toBeNull();
});
