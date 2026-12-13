export function ExtraPages({
  label,
  offset,
  total,
  limit,
  onPage,
  busy = false,
}: {
  label: string;
  offset: number;
  total: number;
  limit: number;
  onPage: (offset: number) => void;
  busy?: boolean;
}) {
  if (total <= limit) return null;
  const previousDisabled = busy || !offset;
  const nextDisabled = busy || offset + limit >= total;
  return (
    <nav className="pagination" aria-label={label}>
      <button
        type="button"
        className="button secondary"
        aria-disabled={previousDisabled}
        onClick={() => {
          if (!previousDisabled) onPage(offset - limit);
        }}
      >
        Previous
      </button>
      <span
        role="status"
        className="secondary-text"
        style={{ minInlineSize: `${3 * String(total).length + 5}ch` }}
      >
        {offset + 1}–{Math.min(offset + limit, total)} of {total}
      </span>
      <button
        type="button"
        className="button secondary"
        aria-disabled={nextDisabled}
        onClick={() => {
          if (!nextDisabled) onPage(offset + limit);
        }}
      >
        Next
      </button>
    </nav>
  );
}
