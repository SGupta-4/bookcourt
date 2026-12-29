/**
 * Gives equal text one spelling, so a faithful quotation matches it: joins split accents and ligatures
 * and drops invisible characters. Keeps the joiners that Indian scripts need.
 */
export const plain = (text: string) =>
  text.normalize("NFKC").replace(/[\0\u00AD\u200B\u2060\uFEFF]/g, "");

/**
 * Groups a chapter's sentences into passages short enough to read as evidence.
 * Returns fewer than two only when the chapter has fewer than two sentences.
 */
export function split(text: string) {
  const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });
  const passages: string[] = [];
  let passage = "";
  const close = (length: number) => {
    if (passage.length <= length) return;
    passages.push(passage.trim());
    passage = "";
  };
  for (const paragraph of plain(text).split(/\n\s*\n/)) {
    const line = paragraph.replace(/\s+/g, " ").trim();
    for (const { segment } of sentences.segment(line)) {
      passage += segment;
      close(600);
    }
    if (passage) passage += " ";
    close(250);
  }
  close(0);
  const found = passages.filter(Boolean);
  if (found.length !== 1) return found;
  const [only] = found;
  // A case needs two passages, so cut a short chapter at the sentence end nearest its middle.
  const middle = only.length / 2;
  const [cut] = Array.from(sentences.segment(only), (s) => s.index)
    .slice(1)
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  return cut ? [only.slice(0, cut).trim(), only.slice(cut)] : [only];
}
