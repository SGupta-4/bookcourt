"use client";
import { useEffect, useState } from "react";
import { send } from "@/lib/client/send";
import type { CaseId } from "@/lib/shared/contracts";
import { JoinForm } from "./Frame";

/** Creates a match on separate devices and opens it. */
export async function invite(caseId: CaseId) {
  const res = await send("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ caseId }),
  });
  if (!res.ok) throw Error();
  const { code } = await res.json();
  location.assign("/rooms?code=" + code);
}

/** Starts or joins a two-player match from the case list. */
export function NewMatch({
  cases,
  rooms,
}: {
  cases: { id: CaseId; question: string }[];
  rooms: boolean;
}) {
  const [busy, setBusy] = useState(true);
  const [error, fail] = useState("");
  useEffect(() => setBusy(false), []);
  return (
    <section className="paper new-match" aria-labelledby="new-match">
      <h2 id="new-match" className="kicker">
        Two players
      </h2>
      {error && <div role="alert">{error}</div>}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const caseId = new FormData(e.currentTarget).get("case") as CaseId;
          const { submitter } = e.nativeEvent as SubmitEvent;
          setBusy(true);
          fail("");
          if ((submitter as HTMLButtonElement).value === "share") {
            location.assign(`/books/frankenstein/${caseId}/versus`);
            return;
          }
          try {
            await invite(caseId);
          } catch {
            fail("Could not create a join code. Try again.");
            setBusy(false);
          }
        }}
      >
        <label htmlFor="case">Book and case</label>
        <select id="case" name="case">
          <optgroup label="Frankenstein">
            {cases.map(({ id, question }) => (
              <option key={id} value={id}>
                {question}
              </option>
            ))}
          </optgroup>
        </select>
        <div className="actions">
          {rooms && (
            <button className="primary" disabled={busy}>
              Create join code
            </button>
          )}
          <button className="secondary" value="share" disabled={busy}>
            Share one device
          </button>
        </div>
      </form>
      {rooms && <JoinForm />}
    </section>
  );
}
