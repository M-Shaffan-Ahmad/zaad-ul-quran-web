import { Fragment } from 'react';
import { findGlossaryEntry, GLOSSARY_REGEX, type GlossaryEntry } from '../data/romanGlossary';

interface InlineGlossaryTextProps {
  text: string;
  onSelectEntry: (entry: GlossaryEntry, matchedWord: string) => void;
}

export function InlineGlossaryText({ text, onSelectEntry }: InlineGlossaryTextProps) {
  if (!text) return null;

  const parts: Array<{ value: string; entry?: GlossaryEntry }> = [];
  let lastIndex = 0;

  GLOSSARY_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = GLOSSARY_REGEX.exec(text)) !== null) {
    const start = match.index;
    const matched = match[0];
    if (start > lastIndex) {
      parts.push({ value: text.slice(lastIndex, start) });
    }
    const entry = findGlossaryEntry(matched);
    parts.push({ value: matched, entry });
    lastIndex = start + matched.length;
  }

  if (lastIndex < text.length) {
    parts.push({ value: text.slice(lastIndex) });
  }

  return (
    <span>
      {parts.map((part, idx) =>
        part.entry ? (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectEntry(part.entry!, part.value)}
            title="Tap for simple Roman Urdu meaning"
            className="inline cursor-pointer rounded px-0.5 font-semibold text-[var(--accent-emerald)] underline decoration-[color-mix(in_srgb,var(--accent-emerald)_45%,transparent)] decoration-dashed underline-offset-4 transition hover:bg-[var(--accent-emerald-soft)]"
          >
            {part.value}
          </button>
        ) : (
          <Fragment key={idx}>{part.value}</Fragment>
        )
      )}
    </span>
  );
}
