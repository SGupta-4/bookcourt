/**
 * Gives equal text one spelling, so a faithful quotation matches it: joins split accents and ligatures
 * and drops invisible characters. Keeps the joiners that Indian scripts need.
 */
export const plain = (text: string) =>
  text.normalize("NFKC").replace(/[\0\u00AD\u200B\u2060\uFEFF]/g, "");
