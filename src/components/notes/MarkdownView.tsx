import { clsx } from 'clsx';
import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { FocusScope } from '../../modules/notes/notes.types';
import {
  blockContainsLine,
  parseBlocks,
  parseInline,
  splitSentences,
  type Block,
  type InlineToken,
} from '../../modules/notes/markdown';

interface MarkdownViewProps {
  text: string;
  activeLine?: number;
  activeOffset?: number;
  dimmed?: boolean;
  focusScope?: FocusScope;
  onToggleTask?: (line: number) => void;
  onTagClick?: (tag: string) => void;
  onWikiClick?: (title: string) => void;
  onLinkClick?: (href: string) => void;
  className?: string;
}

function safeHref(href: string): string | null {
  const value = href.trim();
  if (!value) return null;
  return /^(https?:|mailto:|\/|#)/i.test(value) ? value : null;
}

interface InlineCallbacks {
  onTagClick?: (tag: string) => void;
  onWikiClick?: (title: string) => void;
  onLinkClick?: (href: string) => void;
}

function Inline({ text, ...callbacks }: { text: string } & InlineCallbacks) {
  const tokens = useMemo(() => parseInline(text), [text]);
  return (
    <>
      {tokens.map((token, index) => (
        <InlineTokenView key={index} token={token} {...callbacks} />
      ))}
    </>
  );
}

function InlineTokenView({ token, ...callbacks }: { token: InlineToken } & InlineCallbacks) {
  const { onTagClick, onWikiClick, onLinkClick } = callbacks;
  switch (token.kind) {
    case 'bold':
      return <strong>{token.text}</strong>;
    case 'italic':
      return <em>{token.text}</em>;
    case 'strike':
      return <s>{token.text}</s>;
    case 'code':
      return <code className="og-md-inline-code">{token.text}</code>;
    case 'link': {
      const href = safeHref(token.href ?? '');
      if (!href) return <span>{token.text}</span>;
      return (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="og-md-link"
          onClick={() => onLinkClick?.(href)}
        >
          {token.text}
        </a>
      );
    }
    case 'url': {
      const href = safeHref(token.text);
      if (!href) return <span>{token.text}</span>;
      return (
        <a href={href} target="_blank" rel="noreferrer" className="og-md-link" onClick={() => onLinkClick?.(href)}>
          {token.text}
        </a>
      );
    }
    case 'wiki':
      return (
        <button
          type="button"
          className="og-md-wiki"
          title={`Open ${token.href ?? ''}`}
          onClick={() => onWikiClick?.(token.href ?? token.text)}
        >
          {token.text}
        </button>
      );
    case 'tag':
      return (
        <button
          type="button"
          className="og-md-tag"
          title={`Filter by #${token.href ?? ''}`}
          onClick={() => onTagClick?.(token.href ?? token.text.slice(1))}
        >
          {token.text}
        </button>
      );
    default:
      return <span>{token.text}</span>;
  }
}

interface BlockProps extends InlineCallbacks {
  block: Block;
  dimmed: boolean;
  focusScope: FocusScope;
  active: boolean;
  activeOffset?: number;
  lineStarts: number[];
  onToggleTask?: (line: number) => void;
}

function BlockView({
  block,
  dimmed,
  focusScope,
  active,
  activeOffset,
  lineStarts,
  onToggleTask,
  ...inline
}: BlockProps) {
  switch (block.type) {
    case 'heading': {
      const Tag = block.level <= 1 ? 'h1' : block.level === 2 ? 'h2' : 'h3';
      return (
        <Tag className={clsx(`og-md-h${Math.min(block.level, 3)}`)}>
          <Inline text={block.text} {...inline} />
        </Tag>
      );
    }
    case 'paragraph': {
      if (focusScope !== 'sentence' || !dimmed || !active || activeOffset === undefined) {
        return (
          <p className="og-md-p">
            <Inline text={block.text} {...inline} />
          </p>
        );
      }
      const blockStart = lineStarts[block.line] ?? 0;
      const relative = Math.max(0, activeOffset - blockStart);
      const sentences = splitSentences(block.text);
      const activeIndex = sentences.findIndex((sentence) => relative >= sentence.start && relative <= sentence.end);
      return (
        <p className="og-md-p">
          {sentences.map((sentence, index) => (
            <span key={index} className={clsx(index !== activeIndex && 'og-md-dim')}>
              <Inline text={sentence.text} {...inline} />
            </span>
          ))}
        </p>
      );
    }
    case 'quote':
      return (
        <div className="og-md-quote">
          <Inline text={block.text} {...inline} />
        </div>
      );
    case 'code':
      return (
        <pre className="og-md-code">
          {block.lang && <span className="og-md-code-lang">{block.lang}</span>}
          {block.text}
        </pre>
      );
    case 'hr':
      return <hr className="og-md-hr" />;
    case 'table':
      return (
        <table className="og-md-table">
          <thead>
            <tr>
              {block.header.map((cell, index) => (
                <th key={index}>
                  <Inline text={cell} {...inline} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>
                    <Inline text={cell} {...inline} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag className="og-md-list">
          {block.items.map((item) => {
            const style = { marginLeft: `${item.indent * 16}px` };
            if (item.task) {
              const checked = item.task === 'done';
              return (
                <li key={item.line} className={clsx('og-md-task', checked && 'og-md-task-done')} style={style}>
                  <button
                    type="button"
                    className={clsx('og-md-checkbox', checked && 'og-md-checkbox-checked')}
                    aria-label={checked ? 'Mark as not done' : 'Mark as done'}
                    aria-pressed={checked}
                    onClick={() => onToggleTask?.(item.line)}
                  >
                    <Check size={12} strokeWidth={3} />
                  </button>
                  <span className="og-md-task-text">
                    <Inline text={item.text} {...inline} />
                  </span>
                </li>
              );
            }
            return (
              <li key={item.line} style={style}>
                <Inline text={item.text} {...inline} />
              </li>
            );
          })}
        </Tag>
      );
    }
  }
}

export function MarkdownView({
  text,
  activeLine,
  activeOffset,
  dimmed = false,
  focusScope = 'paragraph',
  onToggleTask,
  onTagClick,
  onWikiClick,
  onLinkClick,
  className,
}: MarkdownViewProps) {
  const blocks = useMemo(() => parseBlocks(text), [text]);
  const lineStarts = useMemo(() => {
    const starts = [0];
    for (let i = 0; i < text.length; i += 1) {
      if (text[i] === '\n') starts.push(i + 1);
    }
    return starts;
  }, [text]);
  const blockRefs = useRef(new Map<number, HTMLElement>());
  const activeBlockLine = activeLine === undefined ? undefined : blocks.find((block) => blockContainsLine(block, activeLine))?.line;

  useEffect(() => {
    if (focusScope !== 'typewriter' || !dimmed || activeBlockLine === undefined) return;
    const element = blockRefs.current.get(activeBlockLine);
    if (!element) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [activeBlockLine, focusScope, dimmed]);

  const setRef = (line: number) => (element: HTMLElement | null) => {
    if (element) blockRefs.current.set(line, element);
    else blockRefs.current.delete(line);
  };

  return (
    <div className={clsx('og-md', className)}>
      {blocks.length === 0 && <p className="og-md-p og-md-dim">Nothing here yet.</p>}
      {blocks.map((block) => {
        const active = activeLine !== undefined && blockContainsLine(block, activeLine);
        return (
          <div
            key={block.line}
            ref={setRef(block.line)}
            className={clsx('og-md-block', dimmed && !active && 'og-md-dim')}
          >
            <BlockView
              block={block}
              dimmed={dimmed}
              focusScope={focusScope}
              active={active}
              activeOffset={activeOffset}
              lineStarts={lineStarts}
              onToggleTask={onToggleTask}
              onTagClick={onTagClick}
              onWikiClick={onWikiClick}
              onLinkClick={onLinkClick}
            />
          </div>
        );
      })}
    </div>
  );
}
