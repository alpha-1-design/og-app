import { bodyOf, firstLineTitle, parseTags } from '../modules/notes/notesUtils';
import type { OgItem } from '../types/OgItem';

export type StickyKind = 'task' | 'idea' | 'reminder' | 'note';

export const STICKY_COLORS = [
  { label: 'Lemon', value: '#f3df7f' },
  { label: 'Peach', value: '#f5c7a9' },
  { label: 'Mint', value: '#bfe6c8' },
  { label: 'Sky', value: '#bedcf2' },
  { label: 'Lilac', value: '#ddd0f2' },
] as const;

const KIND_LABEL: Record<StickyKind, string> = {
  task: 'Task',
  idea: 'Idea',
  reminder: 'Reminder',
  note: 'Note',
};

const KIND_COLOR: Record<StickyKind, string> = {
  task: STICKY_COLORS[2].value,
  idea: STICKY_COLORS[4].value,
  reminder: STICKY_COLORS[1].value,
  note: STICKY_COLORS[0].value,
};

export interface StickyAnalysis {
  kind: StickyKind;
  label: string;
  color: string;
  tags: string[];
  title: string;
  body: string;
  tasks: number;
}

/** Local heuristic filing: instant, private, and predictable enough to trust. */
export function analyzeSticky(raw: string): StickyAnalysis {
  const body = raw.trim();
  const lower = body.toLocaleLowerCase();
  const tags = [...new Set([...parseTags(body), 'sticky'])];
  const tasks = (body.match(/^\s*[-*+]\s+\[[ xX]\]\s+/gm) ?? []).length;
  const hasTask = tasks > 0 || /\b(todo|to-do|task|need to|have to|remember to)\b/.test(lower);
  const hasTime = /\b(today|tonight|tomorrow|next week|next month|deadline|meeting|call|at \d{1,2}(:\d{2})?\s*(am|pm)?)\b/.test(lower);
  const hasIdea = body.includes('?') || /\b(idea|maybe|what if|concept|inspiration| brainstorm)\b/.test(lower);
  const kind: StickyKind = hasTask ? 'task' : hasTime ? 'reminder' : hasIdea ? 'idea' : 'note';
  if (!tags.includes(kind)) tags.push(kind);

  const withoutTags = body.replace(/(?:^|[\s(])#[A-Za-z][\w/-]*/g, ' ').trim();
  return {
    kind,
    label: KIND_LABEL[kind],
    color: KIND_COLOR[kind],
    tags,
    title: firstLineTitle(withoutTags || 'Sticky note'),
    body,
    tasks,
  };
}

export function isStickyNote(item: OgItem): boolean {
  return item.kind === 'note' && item.metadata.sticky === true && !item.flags.hidden;
}

export function stickyBody(item: OgItem): string {
  return bodyOf(item);
}

export function stickyColor(item: OgItem): string {
  const value = item.metadata.stickyColor;
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : STICKY_COLORS[0].value;
}
