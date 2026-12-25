"use client";

type Props = { id?: string; placeholder: string; value: string; onChange: (value: string) => void };

export default function SearchInput({ id, placeholder, value, onChange }: Props) {
  return (
    <div className="admin-search-input">
      <input id={id} type="text" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && value) { e.stopPropagation(); onChange(""); } }} />
      {value && (
        <button type="button" className="admin-search-clear" aria-label="Clear search" onClick={() => onChange("")}>
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="m6 6 8 8M14 6l-8 8" /></svg>
        </button>
      )}
    </div>
  );
}
