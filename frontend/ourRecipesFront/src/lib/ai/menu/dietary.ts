/**
 * Reject explicit contradictory tags, including for replacement suggestions.
 * Missing tags are unknown. This is not a test for allergens or certification.
 */
export function conflictsWithDiet(categories: string | null | undefined, diet?: string | null): boolean {
  const tags = (categories ?? '').split(/[,;|،]/).map(tag => tag.trim().replace(/^#/, ''));
  const meat = tags.some(tag => /^(בשר|בשרי|בשרית|בשריות|עוף|בקר|הודו|כבש|meat)$/i.test(tag));
  const dairy = tags.some(tag => /^(חלב|חלבי|חלבית|חלביות|גבינות|גבינה|dairy)$/i.test(tag));
  switch (diet?.toLowerCase()) {
    case 'pareve': return meat || dairy;
    case 'meat': return dairy;
    case 'dairy': return meat;
    default: return false;
  }
}
