import { ArrowRight, BookOpen, Clock3, Scale } from "lucide-react";
import { Guide } from "@/components/Frame";

export const metadata = {
  title: "BookCourt | Put a book on trial",
  description:
    "A courtroom game for readers. Read a scene, question the lawyers and give your ruling.",
};
const start = (
  <a className="primary" href="/books/frankenstein">
    Start game <ArrowRight />
  </a>
);
export default function Home() {
  return (
    <main className="wrap">
      <div className="banner">
        <div className="art" aria-hidden="true">
          <img src="/castle.webp" alt="" className="castle" />
          <img className="seal" src="/seal.png" alt="" />
        </div>
        <div className="headline">
          <div className="kicker case-no">A courtroom game</div>
          <h1>BookCourt</h1>
          <div className="author">Put a book on trial</div>
          <h2>
            A character stands accused and two lawyers disagree about what the
            book says. You are the judge. Read the scene, catch the claim that
            goes too far and give your ruling.
          </h2>
          <div className="actions">
            {start}
            <a className="secondary" href="#how-to-play">
              Learn how to play
            </a>
          </div>
          <div className="stats">
            <span>
              <Clock3 /> 3 to 5 min
            </span>
            <i />
            <span>
              <BookOpen /> Real passages
            </span>
            <i />
            <span>
              <Scale /> 1 or 2 players
            </span>
          </div>
        </div>
      </div>
      <article id="how-to-play" className="paper trial home">
        <h2>How to play</h2>
        <Guide />
        <h3>A small example</h3>
        <p>Did the guest run away?</p>
        <div className="verdicts">
          <section>
            <div className="kicker">1 · Read</div>
            <blockquote>
              “The door stood open. The guest had apparently left in a hurry.”
            </blockquote>
            <p>This passage is your evidence, so you pin it.</p>
          </section>
          <section>
            <div className="kicker">2 · Object</div>
            <blockquote>“The guest ran away,” says the lawyer.</blockquote>
            <p>
              The witness said <b>apparently</b>. Nobody saw the guest go. Pick
              that word, choose “Intent is inferred” and submit your objection.
            </p>
          </section>
          <section>
            <div className="kicker">3 · Rule</div>
            <blockquote>“Unsupported. An open door is not proof.”</blockquote>
            <p>
              Choose a verdict and explain it in a sentence. Your evidence and
              reasoning earn the points.
            </p>
          </section>
        </div>
        <div className="actions">{start}</div>
      </article>
    </main>
  );
}
