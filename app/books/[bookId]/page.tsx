import { notFound } from "next/navigation";
import {
  readTrial,
  readUploads,
  roomsAvailable,
  uploadsAvailable,
} from "@/lib/server/session";
import { caseIds, hindiCase } from "@/lib/shared/contracts";
import { initial, project } from "@/lib/server/engine";
import { CaseLink } from "@/components/Frame";
import { NewMatch } from "@/components/NewMatch";
import { UploadForm } from "@/components/UploadForm";

export default async function Catalog({
  params,
}: {
  params: Promise<{ bookId: string }>;
}) {
  if ((await params).bookId !== "frankenstein") notFound();
  const trials = await Promise.all(
    caseIds.map(async (id) => project((await readTrial(id)) ?? initial(id))),
  );
  const hindi = project(
    (await readTrial(hindiCase.caseId)) ?? initial(hindiCase.caseId),
  );
  const uploads = (await readUploads()).map(project);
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
            bookId={t.bookId}
            id={t.caseId}
            version={t.version}
            complete={t.phase === "result"}
          />
        </section>
      ))}
      <p className="fine">
        Both cases open with an excerpt from Chapter 5. Your rulings are saved
        separately on this browser.
      </p>
      <NewMatch
        cases={caseIds.map((id, i) => ({ id, question: trials[i].question }))}
        rooms={roomsAvailable}
      />
      <h2>Hindi book</h2>
      <section className="paper case-row">
        <div lang="hi">
          <div className="kicker">
            {hindi.title} · {hindi.author}
          </div>
          <h2>{hindi.question}</h2>
          <p>भाग 3 और 4 · 1 hearing · 3 min</p>
        </div>
        <CaseLink
          bookId={hindi.bookId}
          id={hindi.caseId}
          version={hindi.version}
          complete={hindi.phase === "result"}
        />
      </section>
      {(uploadsAvailable || uploads.length > 0) && <h2>Your books</h2>}
      {uploads.map((t) => (
        <section className="paper case-row" key={t.caseId}>
          <div>
            <div className="kicker">{t.title}</div>
            <h2>{t.question}</h2>
            <p>{t.readings[0].chapter} · 1 hearing · 3 min</p>
          </div>
          <CaseLink
            bookId={t.bookId}
            id={t.caseId}
            version={t.version}
            complete={t.phase === "result"}
          />
        </section>
      ))}
      {uploadsAvailable && <UploadForm />}
    </main>
  );
}
