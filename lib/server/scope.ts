import "server-only";
import { z } from "zod";

const schedule = z.strictObject({
  scope: z.enum(["single", "selected", "full"]),
  chapters: z.array(z.string()).optional(),
  excerpts: z.record(z.string(), z.array(z.string()).min(1)).optional(),
  hearings: z
    .array(
      z.strictObject({
        id: z.string(),
        after: z.string(),
        exhibits: z.array(z.string()),
      }),
    )
    .min(1),
});
type Edition = {
  sections: { id: string }[];
  exhibits: Record<string, { sectionId: string }>;
};
export function resolve(edition: Edition, input: z.input<typeof schedule>) {
  const { scope, chapters, hearings, excerpts } = schedule.parse(input);
  const order = edition.sections.map((s) => s.id);
  const list = chapters ?? order;
  if (
    !list.length ||
    new Set(order).size !== order.length ||
    (scope === "full"
      ? chapters || excerpts
      : !chapters || (scope === "single" ? list.length !== 1 : list.length < 2))
  )
    throw Error("Invalid scope");
  let last = -1;
  const allowed = new Set<string>();
  const assignments = list.map((id) => {
    const pos = order.indexOf(id);
    if (pos <= last) throw Error("Section missing or out of order");
    last = pos;
    const ids =
      excerpts?.[id] ??
      Object.keys(edition.exhibits).filter(
        (k) => edition.exhibits[k].sectionId === id,
      );
    for (const key of ids) {
      if (edition.exhibits[key]?.sectionId !== id || allowed.has(key))
        throw Error("Invalid exhibit");
      allowed.add(key);
    }
    return { id, ids, hearing: hearings.find((h) => h.after === id) };
  });
  if (Object.keys(excerpts ?? {}).some((id) => !list.includes(id)))
    throw Error("Unassigned excerpt");
  let previous = -1;
  const seen = new Set<string>();
  for (const h of hearings) {
    const end = list.indexOf(h.after);
    if (end <= previous || seen.has(h.id)) throw Error("Invalid checkpoint");
    if (
      h.exhibits.some(
        (key) =>
          !allowed.has(key) ||
          list.indexOf(edition.exhibits[key].sectionId) > end,
      )
    )
      throw Error("Exhibit unavailable");
    previous = end;
    seen.add(h.id);
  }
  if (previous !== list.length - 1) throw Error("Missing final hearing");
  return assignments;
}
