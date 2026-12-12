import { expect, describe, it } from 'vitest';
import { hebrewSearch } from '@/lib/recipes/hebrewSearch';

describe('Hebrew search intent', () => {
  it('keeps the dish and combines ingredient, exclusion and preparation limits', () => {
    expect(hebrewSearch('מרק קל עם עדשים ובצל בלי חלב ושמנת עד חצי שעה')).toEqual({
      query: 'מרק', difficulty: 'easy', preparationTime: 30,
      includeTerms: ['עדשים', 'בצל'], excludeTerms: ['חלב', 'שמנת']
    });
  });
  it('keeps compound ingredients and vanilla intact, removing duplicate ingredients', () => {
    expect(hebrewSearch('יש לי חלב, תמצית וניל, חלב וסוכר ללא גלוטן')).toEqual({
      query: '', includeTerms: ['חלב', 'תמצית וניל', 'סוכר'], excludeTerms: ['גלוטן']
    });
  });
  it('extracts explicit minutes and does not turn ingredient quantities into time', () => {
    expect(hebrewSearch('מתכון לעוגה עם 3 ביצים ב־20 דקות')).toMatchObject({
      query: 'עוגה', preparationTime: 20, includeTerms: ['3 ביצים']
    });
  });
  it.each(['עוגת גבינה', 'איך מכינים לחם', 'מרק בלי', 'עם תפוח או אגס', '״מרק״', 'מעמול'])('preserves literal text for %s', text => {
    expect(hebrewSearch(text)).toBeNull();
  });
});
