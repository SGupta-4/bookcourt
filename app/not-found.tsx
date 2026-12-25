export default function NotFound() {
  return (
    <main className="wrap library">
      <div className="kicker">Page not found</div>
      <h1>No case here</h1>
      <p>
        The link may be wrong. A case from your own book is private to one
        browser and expires after 90 days without play.
      </p>
      <div className="actions">
        <a className="primary" href="/books/frankenstein">
          Browse cases
        </a>
      </div>
    </main>
  );
}
