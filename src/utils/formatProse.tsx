import React from 'react';

/**
 * Formats roleplay prose cleanly:
 * - Dialogue in "double quotes" stands out crisply
 * - *Actions / thoughts* in asterisks render as expressive italics
 * - **Bold** and `inline code` render cleanly
 * - (OOC: ...) lines get subtle out-of-character styling
 */
function renderInlineTokens(line: string, keyPrefix: string): React.ReactNode[] {
  const tokenRx = /(\*\*[^*]+\*\*|\*[^*]+\*|"[^"\n]+"|`[^`\n]+`)/g;
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRx.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-${idx++}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`${keyPrefix}-${idx++}`} className="italic text-white/75">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('"') && token.endsWith('"')) {
      parts.push(
        <span key={`${keyPrefix}-${idx++}`} className="font-medium text-white">
          {token}
        </span>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      // In SillyTavern character cards, multi-word backticks commonly denote internal monologue/thoughts.
      if (inner.includes(' ') || inner.length > 24) {
        parts.push(
          <em key={`${keyPrefix}-${idx++}`} className="italic accent-text opacity-90">
            {inner}
          </em>
        );
      } else {
        parts.push(
          <code
            key={`${keyPrefix}-${idx++}`}
            className="font-mono-code rounded bg-white/10 px-1.5 py-0.5 text-[0.86em] text-white/90"
          >
            {inner}
          </code>
        );
      }
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < line.length) {
    parts.push(line.slice(lastIdx));
  }
  return parts;
}

export function FormattedProse({ text }: { text: string }) {
  const paragraphs = text.split(/\n{2,}/);
  return (
    <div className="space-y-3 text-[15px] leading-[1.72] text-white/90">
      {paragraphs.map((para, pIdx) => {
        const lines = para.split('\n');
        return (
          <p key={pIdx} className="whitespace-pre-wrap break-words">
            {lines.map((line, lIdx) => {
              const isOocLine = /^\s*\(?OOC:/i.test(line);
              return (
                <React.Fragment key={lIdx}>
                  {lIdx > 0 && <br />}
                  {isOocLine ? (
                    <span className="inline-block rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-[13px] text-amber-200/90">
                      {line}
                    </span>
                  ) : (
                    renderInlineTokens(line, `${pIdx}-${lIdx}`)
                  )}
                </React.Fragment>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}
