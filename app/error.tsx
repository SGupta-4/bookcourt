"use client";
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="wrap library">
      <div className="kicker">Something went wrong</div>
      <h1>Court is adjourned</h1>
      <p>
        We could not load this page. Your saved progress may be unavailable for
        a moment. Trying again does not change it.
      </p>
      <div className="actions">
        <button className="primary" onClick={() => retry()}>
          Try again
        </button>
        <a className="secondary" href="/">
          Home
        </a>
      </div>
    </main>
  );
}
