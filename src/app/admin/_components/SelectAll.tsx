'use client';

/** Header checkbox that toggles every `name="ids"` checkbox in the same form. */
export function SelectAll() {
  return (
    <input
      type="checkbox"
      aria-label="select all on this page"
      className="size-4 accent-[var(--ink)]"
      onChange={(e) => {
        const form = e.currentTarget.form;
        form?.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((c) => (c.checked = e.currentTarget.checked));
      }}
    />
  );
}
