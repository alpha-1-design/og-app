import {
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Table,
  type LucideIcon,
} from 'lucide-react';

export interface SlashItem {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  keywords: string[];
}

export const SLASH_ITEMS: SlashItem[] = [
  { id: 'h1', label: 'Heading 1', hint: 'Large section title', icon: Heading1, keywords: ['h1', 'heading', 'title'] },
  { id: 'h2', label: 'Heading 2', hint: 'Medium section title', icon: Heading2, keywords: ['h2', 'heading', 'section'] },
  { id: 'h3', label: 'Heading 3', hint: 'Small section title', icon: Heading3, keywords: ['h3', 'heading', 'subsection'] },
  { id: 'bullet', label: 'Bullet list', hint: 'Unordered list item', icon: List, keywords: ['bullet', 'ul', 'list', 'unordered'] },
  { id: 'numbered', label: 'Numbered list', hint: 'Ordered list item', icon: ListOrdered, keywords: ['numbered', 'ol', 'list', 'ordered'] },
  { id: 'task', label: 'Task', hint: 'Checkbox item', icon: ListChecks, keywords: ['task', 'todo', 'check', 'checkbox'] },
  { id: 'quote', label: 'Quote', hint: 'Blockquote', icon: Quote, keywords: ['quote', 'blockquote', 'callout'] },
  { id: 'code', label: 'Code block', hint: 'Fenced code', icon: Code, keywords: ['code', 'pre', 'fence'] },
  { id: 'divider', label: 'Divider', hint: 'Horizontal rule', icon: Minus, keywords: ['divider', 'hr', 'rule', 'separator'] },
  { id: 'table', label: 'Table', hint: 'Two-column table', icon: Table, keywords: ['table', 'grid', 'columns'] },
  { id: 'link', label: 'Link', hint: 'Inline link', icon: LinkIcon, keywords: ['link', 'url', 'href'] },
  { id: 'image', label: 'Image', hint: 'Embed a local image', icon: Image, keywords: ['image', 'img', 'picture', 'photo'] },
];

export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const needle = query.toLowerCase();
  if (!needle) return items;
  return items.filter((item) => {
    if (item.label.toLowerCase().includes(needle)) return true;
    if (item.id.includes(needle)) return true;
    return item.keywords.some((keyword) => keyword.includes(needle));
  });
}

export const SORT_OPTIONS = [
  { id: 'edited', label: 'Edited' },
  { id: 'created', label: 'Created' },
  { id: 'title', label: 'Title A–Z' },
] as const;

export interface ShortcutGroup {
  label: string;
  items: Array<{ keys: string[]; action: string }>;
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    label: 'Notes',
    items: [
      { keys: ['⌘', 'N'], action: 'New note' },
      { keys: ['⌘', '⇧', 'F'], action: 'Find in note' },
      { keys: ['⌘', '⇧', 'D'], action: 'Toggle raw Markdown' },
      { keys: ['⌘', 'P'], action: 'Toggle pin' },
      { keys: ['⌘', 'D'], action: 'Focus mode' },
      { keys: ['?'], action: 'Shortcut cheat sheet' },
    ],
  },
  {
    label: 'Formatting',
    items: [
      { keys: ['⌘', 'B'], action: 'Bold' },
      { keys: ['⌘', 'I'], action: 'Italic' },
      { keys: ['⌘', '⇧', 'X'], action: 'Strikethrough' },
      { keys: ['⌘', '⌥', '1'], action: 'Heading 1' },
      { keys: ['⌘', '⌥', '2'], action: 'Heading 2' },
      { keys: ['⌘', '⌥', '3'], action: 'Heading 3' },
      { keys: ['⌘', '⌥', '4'], action: 'Task' },
      { keys: ['⌘', '⌥', '5'], action: 'Bullet list' },
      { keys: ['⌘', '⌥', '6'], action: 'Quote' },
      { keys: ['⌘', 'K'], action: 'Insert link (in editor)' },
    ],
  },
  {
    label: 'Editor',
    items: [
      { keys: ['Tab'], action: 'Indent list / quote' },
      { keys: ['⇧', 'Tab'], action: 'Outdent list / quote' },
      { keys: ['Enter'], action: 'Continue list / quote' },
      { keys: ['Esc'], action: 'Exit focus, clear search, back' },
      { keys: ['⌘', 'Z'], action: 'Undo' },
      { keys: ['⌘', '⇧', 'Z'], action: 'Redo' },
    ],
  },
];

export const EDITOR_PLACEHOLDER = 'Start writing… # tags · [[links]] · - tasks';
