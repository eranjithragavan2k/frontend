"use client";

import { useState, type ReactNode } from "react";

interface FormattedResponseProps {
  content: string;
}

function ResponseCode({ language, code }: { language: string; code: string }) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");

  const copyCode = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(code);
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 1_500);
    } catch {
      setCopyStatus("failed");
    }
  };

  return (
    <details className="response-code" open={["bash", "sh", "shell"].includes(language.toLowerCase())}>
      <summary>{language} · click to expand</summary>
      <button
        type="button"
        className="response-code-copy"
        onClick={() => void copyCode()}
        aria-label={copyStatus === "copied" ? "Code copied" : "Copy code"}
        title={copyStatus === "failed" ? "Clipboard access failed" : undefined}
      >
        <span aria-hidden="true">{copyStatus === "copied" ? "Copied" : copyStatus === "failed" ? "Copy failed" : "Copy code"}</span>
      </button>
      <pre><code>{code}</code></pre>
    </details>
  );
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const tokenPattern = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIndex = 0;

  for (const match of text.matchAll(tokenPattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push(text.slice(lastIndex, index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${tokenIndex++}`;
    if (token.startsWith("`")) {
      nodes.push(<code className="inline-code" key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("**") || token.startsWith("__")) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    lastIndex = index + token.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function isBlockStart(line: string): boolean {
  return /^```|^#{1,3}\s+|^\s*[-*+]\s+|^\s*\d+[.)]\s+/.test(line);
}

export default function FormattedResponse({ content }: FormattedResponseProps) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let index = 0;
  let blockIndex = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const blockKey = `response-block-${blockIndex++}`;
    const codeFence = line.match(/^```([\w+-]*)\s*$/);
    if (codeFence) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const language = codeFence[1] || "Code";
      blocks.push(
        <ResponseCode language={language} code={codeLines.join("\n")} key={blockKey} />,
      );
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const Heading = heading[1].length === 1 ? "h2" : heading[1].length === 2 ? "h3" : "h4";
      blocks.push(
        <Heading className={`response-heading response-heading-${heading[1].length}`} key={blockKey}>
          {renderInline(heading[2], blockKey)}
        </Heading>,
      );
      index += 1;
      continue;
    }

    const listMatch = line.match(/^\s*([-*+])\s+(.+)|^\s*(\d+)[.)]\s+(.+)/);
    if (listMatch) {
      const ordered = listMatch[3] !== undefined;
      const items: ReactNode[] = [];
      while (index < lines.length) {
        const itemMatch = lines[index].match(/^\s*[-*+]\s+(.+)|^\s*\d+[.)]\s+(.+)/);
        if (!itemMatch) break;
        const itemText = itemMatch[1] ?? itemMatch[2];
        items.push(<li key={`${blockKey}-item-${items.length}`}>{renderInline(itemText, `${blockKey}-${items.length}`)}</li>);
        index += 1;
      }
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List className={`response-list ${ordered ? "ordered" : "unordered"}`} key={blockKey}>
          {items}
        </List>,
      );
      continue;
    }

    const paragraphLines = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) {
      paragraphLines.push(lines[index]);
      index += 1;
    }
    blocks.push(
      <p className="response-paragraph" key={blockKey}>
        {paragraphLines.map((paragraphLine, lineIndex) => (
          <span key={`${blockKey}-line-${lineIndex}`}>
            {lineIndex > 0 && <br />}
            {renderInline(paragraphLine, `${blockKey}-line-${lineIndex}`)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="formatted-response">{blocks}</div>;
}
