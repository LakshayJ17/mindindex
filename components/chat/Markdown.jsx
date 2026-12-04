import { parseInline, parseMarkdown, safeHref } from "@/lib/markdown";

function hostOf(href) {
  try {
    const url = new URL(href);
    return url.protocol === "mailto:" ? url.pathname : url.hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

function withBreaks(text, key) {
  return text
    .split("\n")
    .flatMap((part, i) => (i === 0 ? [part] : [<br key={`${key}-br${i}`} />, part]));
}

function Citation({ num, onCite }) {
  return (
    <button
      type="button"
      onClick={() => onCite?.(num)}
      aria-label={`Show source ${num}`}
      className="relative -top-px mx-0.5 inline-flex select-none h-[1.15rem] min-w-[1.15rem] items-center justify-center rounded border border-line bg-surface-2 px-1 align-middle font-mono text-[10px] leading-none text-fg-muted transition-colors hover:border-accent/50 hover:text-accent"
    >
      {num}
    </button>
  );
}

function renderInline(nodes, ctx, prefix) {
  const out = [];
  nodes.forEach((node, i) => {
    const key = `${prefix}-${i}`;
    if (typeof node === "string") {
      out.push(...withBreaks(node, key));
      return;
    }
    switch (node.type) {
      case "code":
        out.push(<code key={key}>{node.text}</code>);
        break;
      case "strong":
        out.push(<strong key={key}>{renderInline(node.children, ctx, key)}</strong>);
        break;
      case "em":
        out.push(<em key={key}>{renderInline(node.children, ctx, key)}</em>);
        break;
      case "link": {
        // Only links that appear word for word in the retrieved passages are
        // clickable. A planted passage could otherwise get the model to build
        // a link carrying the reader's earlier questions to another site.
        const href = safeHref(node.href);
        const label = renderInline(node.children, ctx, key);
        out.push(
          href && ctx.allowedLinks?.has(href) ? (
            // The destination is always visible, so a link from a document
            // can't hide where it goes behind friendly text.
            <a key={key} href={href} target="_blank" rel="noopener noreferrer nofollow">
              {label}
              <span className="ml-1 font-mono text-[0.8em] text-fg-subtle no-underline">({hostOf(href)})</span>
            </a>
          ) : (
            <span key={key}>
              {label}
              {href && (
                <span className="ml-1 break-all font-mono text-[0.8em] text-fg-subtle" title="Not opened: this link isn't in the cited passages">
                  ({href.length > 80 ? `${href.slice(0, 80)}…` : href})
                </span>
              )}
            </span>
          )
        );
        break;
      }
      case "cite": {
        if (node.num < 1 || node.num > ctx.citeCount) {
          out.push(`[${node.num}]`);
          break;
        }
        // Keep trailing punctuation on the same line as the chip.
        const next = nodes[i + 1];
        const glued = typeof next === "string" && /^[.,;:!?)]/.test(next) ? next[0] : "";
        if (glued) nodes[i + 1] = next.slice(1);
        out.push(
          <span key={key} className="whitespace-nowrap">
            <Citation num={node.num} onCite={ctx.onCite} />
            {glued}
          </span>
        );
        break;
      }
      default:
        break;
    }
  });
  return out;
}

const inline = (text, ctx, key) => renderInline(parseInline(text), ctx, key);

function renderBlocks(blocks, ctx, prefix = "b") {
  return blocks.map((block, i) => {
    const key = `${prefix}-${i}`;
    switch (block.type) {
      case "heading": {
        const Tag = block.level <= 2 ? "h3" : "h4";
        return <Tag key={key}>{inline(block.text, ctx, key)}</Tag>;
      }
      case "code":
        return (
          <pre key={key}>
            <code>{block.text}</code>
          </pre>
        );
      case "rule":
        return <hr key={key} />;
      case "quote":
        return <blockquote key={key}>{renderBlocks(block.children, ctx, key)}</blockquote>;
      case "table":
        return (
          <table key={key}>
            <thead>
              <tr>
                {block.header.map((cell, c) => (
                  <th key={c}>{inline(cell, ctx, `${key}-h${c}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {block.header.map((_, c) => (
                    <td key={c}>{inline(row[c] ?? "", ctx, `${key}-${r}-${c}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      case "list": {
        const Tag = block.ordered ? "ol" : "ul";
        return (
          <Tag key={key} start={block.start !== 1 ? block.start : undefined}>
            {block.items.map((item, j) => {
              const itemKey = `${key}-${j}`;
              const tight = item.length === 1 && item[0].type === "paragraph";
              return (
                <li key={itemKey}>
                  {tight ? inline(item[0].text, ctx, itemKey) : renderBlocks(item, ctx, itemKey)}
                </li>
              );
            })}
          </Tag>
        );
      }
      default:
        return <p key={key}>{inline(block.text, ctx, key)}</p>;
    }
  });
}

export default function Markdown({ text, citeCount = 0, onCite, allowedLinks }) {
  let blocks = null;
  try {
    blocks = parseMarkdown(text);
  } catch {
    blocks = null;
  }
  return (
    <div className="prose-chat">
      {blocks ? (
        renderBlocks(blocks, { citeCount, onCite, allowedLinks })
      ) : (
        <p className="whitespace-pre-wrap">{text}</p>
      )}
    </div>
  );
}
