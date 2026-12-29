"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {
  CircleHelp,
  LibraryBig,
  X,
  ArrowRight,
  Scale,
  BookOpen,
  Pin,
  Users,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { send } from "@/lib/client/send";
import { codeSchema } from "@/lib/shared/contracts";
export function Modal({
  title,
  children,
  onClose,
  sheet = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  sheet?: boolean;
}) {
  // There is no Dialog.Trigger, so remember what opened this to return focus to it.
  const [opener] = useState(() => document.activeElement);
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={"modal paper " + (sheet ? "sheet" : "")}
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            // Closing can also move to a new step, which takes focus itself.
            if (
              document.activeElement === document.body &&
              opener instanceof HTMLElement
            )
              opener.focus();
          }}
        >
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Close className="close" aria-label="Close">
            <X size={21} />
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Guide() {
  return (
    <div className="guide">
      <BookOpen />
      <div>
        <strong>Read the scene</strong>
        <p>
          You are the judge. Tap a passage to save it as evidence. You can
          change your selection later.
        </p>
      </div>
      <Scale />
      <div>
        <strong>Question the arguments</strong>
        <p>
          Compare each lawyer’s claim with the book. Ask the witness, challenge
          a word or let the claim stand.
        </p>
      </div>
      <Pin />
      <div>
        <strong>Give your ruling</strong>
        <p>
          Cite one passage per scene and explain your decision. You earn points
          for your evidence and reasoning, whichever verdict you choose.
        </p>
      </div>
      <Users />
      <div>
        <strong>Play with a friend</strong>
        <p>
          Pick a case under Two players in Browse cases. Share one device, or
          send a join code to play on two. Each choose lawyer or judge. AI fills
          the empty seats.
        </p>
      </div>
    </div>
  );
}
export function Header() {
  const [help, setHelp] = useState(false);
  return (
    <header>
      <nav className="wrap">
        <a className="brand" href="/">
          <img src="/icon.svg" alt="" width="40" height="40" />
          BookCourt
        </a>
        <a className="navlink" href="/books/frankenstein">
          <LibraryBig />
          Browse cases
        </a>
        <span className="divider" />
        <button
          className="navlink"
          onClick={() => setHelp(true)}
          aria-label="How to play"
        >
          <CircleHelp />
          <span>How to play</span>
        </button>
      </nav>
      {help && (
        <Modal title="How to play" onClose={() => setHelp(false)}>
          <Guide />
          <button className="primary" onClick={() => setHelp(false)}>
            Got it <ArrowRight />
          </button>
        </Modal>
      )}
    </header>
  );
}
/** Typing a code is a choice to play, so this joins at once. Opening a link asks first. */
export function JoinForm() {
  const [busy, setBusy] = useState(true);
  const [error, fail] = useState("");
  useEffect(() => setBusy(false), []);
  async function join(typed: FormDataEntryValue | null) {
    const code = codeSchema.safeParse(typed);
    if (!code.success) return fail("Check the code. It has six characters.");
    setBusy(true);
    fail("");
    try {
      const res = await send("/api/rooms/" + code.data, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "JOIN" }),
      });
      if (res.ok) {
        location.assign("/rooms?code=" + code.data);
        return;
      }
      fail(
        res.status === 404
          ? "No match found. Check the code with the other player. Codes expire after a day."
          : res.status === 422
            ? "This match already has two players."
            : "Could not join the match. Try again.",
      );
    } catch {
      fail("Could not reach the match. Check your connection and try again.");
    }
    setBusy(false);
  }
  return (
    <form
      className="join"
      onSubmit={(e) => {
        e.preventDefault();
        join(new FormData(e.currentTarget).get("code"));
      }}
    >
      <label htmlFor="code">Have a join code?</label>
      <input
        id="code"
        name="code"
        required
        minLength={6}
        maxLength={6}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
      />
      <button className="secondary" disabled={busy}>
        Join match
      </button>
      {error && <div role="alert">{error}</div>}
    </form>
  );
}
export function CaseLink({
  bookId,
  id,
  version,
  complete,
}: {
  bookId: string;
  id: string;
  version: number;
  complete: boolean;
}) {
  const path = `${bookId}/${id}`;
  const href = "/books/" + path;
  const [failure, setFailure] = useState(false);
  return (
    <div>
      {complete ? (
        <>
          <button
            className="primary"
            onClick={async () => {
              if (
                !confirm("Replace your saved result and start this case again?")
              )
                return;
              try {
                const res = await fetch("/api/trials/" + path + "/action", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    type: "RESTART",
                    payload: {},
                    version,
                  }),
                });
                if (res.ok || res.status === 409) {
                  location.assign(href);
                  return;
                }
              } catch {}
              setFailure(true);
            }}
          >
            Replay <ArrowRight />
          </button>
          <a className="minor" href={href}>
            View result
          </a>
        </>
      ) : (
        <a href={href} className="primary">
          {version ? "Resume" : "Start"} <ArrowRight />
        </a>
      )}
      {bookId === "frankenstein" && (
        <a className="minor" href={href + "/versus"}>
          Two players
        </a>
      )}
      {failure && <p role="alert">Could not restart. Try again.</p>}
    </div>
  );
}
