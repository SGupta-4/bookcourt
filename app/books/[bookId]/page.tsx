import { notFound } from "next/navigation";
import { readTrial, roomsAvailable } from "@/lib/server/session";
import { caseIds } from "@/lib/shared/contracts";
import { initial, project } from "@/lib/server/engine";
import { CaseLink, JoinForm } from "@/components/Frame";

export default async function Catalog({
  params,
}: {
  params: Promise<{ bookId: string }>;
}) {
  if ((await params).bookId !== "frankenstein") notFound();
  const trials = await Promise.all(
    caseIds.map(async (id) => project((await readTrial(id)) ?? initial(id))),
  );
  return (
    <main className="wrap library">
      <div className="kicker">Browse cases</div>
      <h1>Frankenstein</h1>
      <p>Mary Shelley · Two cases</p>
      {trials.map((t, i) => (
        <section className="paper case-row" key={t.caseId}>
          <div>
            <div className="kicker">
              Case 00{i + 1} · {i ? "Single chapter" : "Selected scenes"}
            </div>
            <h2>{t.question}</h2>
            <p>
              {i
                ? "Chapter 5 · 1 hearing · 3 min"
                : "Chapters 5 and 12 · 2 hearings · 5 min"}
            </p>
          </div>
          <CaseLink
            id={t.caseId}
            version={t.version}
            complete={t.phase === "result"}
          />
        </section>
      ))}
      {roomsAvailable && <JoinForm />}
      <p className="fine">
        Both cases open with an excerpt from Chapter 5. Your rulings are saved
        separately on this browser.
      </p>
    </main>
  );
}
