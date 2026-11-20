import { clsx } from 'clsx';
import {
  ArrowLeft,
  Bell,
  Bold,
  Calendar,
  ChevronDown,
  Code,
  Heading,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  MoreVertical,
  Palette,
  PenLine,
  Pin,
  Play,
  Quote,
  Keyboard,
  Redo2,
  Search,
  Share2,
  Square,
  Strikethrough,
  Trash2,
  Undo2,
  Users,
  X,
  Focus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { OgItem } from '../../types/OgItem';
import { useLibraryStore } from '../../store/useLibraryStore';
import { ALARM_SOUND_NONE, normalizeAlarmSound, type AlarmSoundSelection } from '../../services/alarmTone';
import { clampPortion, loadPreview, playPreview, releasePreview, stopPreview } from '../../services/alarmPreview';
import { getPlatform } from '../../platform/runtime';
import type { FocusScope } from '../../modules/notes/notes.types';
import { EDITOR_PLACEHOLDER, SLASH_ITEMS, filterSlashItems } from '../../modules/notes/constants';
import {
  autoPair,
  applyBlockType,
  backspaceKey,
  enterKey,
  slashQueryAt,
  spaceShortcut,
  tabKey,
  wrapSelection,
  type BlockType,
  type TextEdit,
  type TextState,
} from '../../modules/notes/shortcuts';
import {
  lineAtOffset,
  parseTags,
  readingTime,
  removeTag as removeTagToken,
  toggleTaskAtLine,
  wordCount,
  bodyOf,
} from '../../modules/notes/notesUtils';
import { OnScreenKeyboard } from './OnScreenKeyboard';
import { WhiteboardCanvas } from './WhiteboardCanvas';
import { SketchPreview } from './SketchPreview';
import type { Stroke } from '../../services/whiteboardGeometry';
import { useMediaQuery } from './useMediaQuery';
import { useKeyboardStore } from '../../store/useKeyboardStore';
import { useChromeStore } from '../../store/useChromeStore';
import { contextAt } from '../../modules/notes/prediction';
import { deleteAt, insertKey, moveByChar } from '../../modules/notes/typing';
import { MarkdownView } from './MarkdownView';
import { normalizeAttachments, type Attachment } from '../../modules/notes/attachments';
import { NOTE_THEMES, noteTheme, noteThemeStyle } from '../../modules/notes/noteThemes';
import { NoteAttachments } from './NoteAttachments';
import { IconButton } from './IconButton';
import { Popover } from '../ui/Popover';
import { SlashMenu } from './SlashMenu';
import { TagChip } from './TagChip';

const SLASH_BLOCK: Record<string, BlockType> = {
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  bullet: 'bullet',
  numbered: 'numbered',
  task: 'task',
  quote: 'quote',
  code: 'code',
  divider: 'divider',
  table: 'table',
  link: 'link',
};

const ALT_BLOCKS: Record<string, BlockType> = {
  '1': 'h1',
  '2': 'h2',
  '3': 'h3',
  '4': 'task',
  '5': 'bullet',
  '6': 'quote',
};

const SCOPES: FocusScope[] = ['paragraph', 'sentence', 'typewriter'];

interface NoteEditorProps {
  item: OgItem;
  allTags: string[];
  saving: boolean;
  savedAt: number | null;
  focusMode: boolean;
  focusScope: FocusScope;
  compact: boolean;
  onScopeChange: (scope: FocusScope) => void;
  onToggleFocus: () => void;
  onChangeBody: (body: string) => void;
  onChangeTitle: (title: string) => void;
  onChangeBackground: (id: string) => void;
  onChangeAttachments: (attachments: Attachment[]) => void;
  onChangeReminder: (at: number | undefined) => void;
  onChangeAlarmSound: (sound: AlarmSoundSelection | undefined) => void;
  onShare: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
  onTagClick: (tag: string) => void;
  onOpenWiki: (title: string) => void;
  /** Notes that already link here, shown under the preview. */
  backlinks?: Array<{ id: string; title: string; excerpt: string }>;
  onOpenBacklink?: (id: string) => void;
  onDaily: () => void;
  onExport: () => void;
  onBack: () => void;
  drawing?: Stroke[];
  onChangeDrawing?: (strokes: Stroke[]) => void;
  /** Opened straight into the sketch surface, used by "New sketch". */
  startInSketch?: boolean;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function formatSeconds(total: number): string {
  const safe = Math.max(0, Math.floor(total));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function formatReminderTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function datetimeLocalValue(ts: number): string {
  const date = new Date(ts);
  const pad = (value: number) => `${value}`.padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function findPositions(text: string, query: string): number[] {
  if (!query) return [];
  const haystack = text.toLowerCase();
  const needle = query.toLowerCase();
  const positions: number[] = [];
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    positions.push(index);
    index = haystack.indexOf(needle, index + needle.length);
  }
  return positions;
}

export function NoteEditor({
  item,
  allTags,
  saving,
  savedAt,
  focusMode,
  focusScope,
  compact,
  onScopeChange,
  onToggleFocus,
  onChangeBody,
  onChangeTitle,
  onChangeBackground,
  onChangeAttachments,
  onChangeReminder,
  onChangeAlarmSound,
  onShare,
  onTogglePin,
  onDelete,
  onTagClick,
  onOpenWiki,
  backlinks = [],
  onOpenBacklink,
  onDaily,
  onExport,
  onBack,
  drawing = [],
  onChangeDrawing,
  startInSketch = false,
}: NoteEditorProps) {
  const [text, setText] = useState(() => {
    const body = item.metadata.body;
    return typeof body === 'string' ? body : '';
  });
  const [title, setTitle] = useState(item.title);
  const [mode, setMode] = useState<'write' | 'preview'>(() =>
    (typeof item.metadata.body === 'string' ? item.metadata.body : '').trim() ? 'preview' : 'write',
  );
  const [slash, setSlash] = useState<{ query: string; index: number } | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findOffset, setFindOffset] = useState(-1);
  const [findActive, setFindActive] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [sketchOpen, setSketchOpen] = useState(() => Boolean(startInSketch) && Boolean(onChangeDrawing));
  const [reminderOpen, setReminderOpen] = useState(false);
  const [reminderInput, setReminderInput] = useState('');
  const [alarmPortion, setAlarmPortion] = useState({ start: 0, end: 0 });
  const [alarmDuration, setAlarmDuration] = useState(0);
  const [alarmPreparing, setAlarmPreparing] = useState(false);
  const [alarmPrepareError, setAlarmPrepareError] = useState<string | null>(null);
  const [alarmPreviewing, setAlarmPreviewing] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [caret, setCaret] = useState({ line: 0, offset: 0 });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const caretRef = useRef(text.length);
  const findRef = useRef<HTMLInputElement>(null);
  const paletteRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef(text);
  const positionsRef = useRef<number[]>([]);
  const alarmSoundRef = useRef<string | null>(null);
  const prepareTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  textRef.current = text;
  positionsRef.current = findPositions(text, findQuery);

  const tags = useMemo(() => parseTags(text), [text]);
  const theme = noteTheme(item.metadata.background);
  const rawReminder = item.metadata.reminderAt;
  const reminderAt = typeof rawReminder === 'number' && Number.isFinite(rawReminder) ? rawReminder : null;
  const words = useMemo(() => wordCount(text), [text]);
  const libraryItems = useLibraryStore((state) => state.items);
  const keyboard = useKeyboardStore((state) => state.keyboard);
  const updateKeyboard = useKeyboardStore((state) => state.update);
  const loadKeyboard = useKeyboardStore((state) => state.load);
  const keyboardSplitCapable = useMediaQuery('(orientation: landscape) and (min-width: 700px)');
  const keyboardActive = keyboard.enabled;
  const splitKeyboard = keyboardActive && keyboardSplitCapable;
  const keyboardPosition: 'left' | 'right' = keyboard.side === 'left' ? 'right' : 'left';

  useEffect(() => {
    void loadKeyboard().catch(() => undefined);
  }, [loadKeyboard]);

  // The in-app keyboard owns the bottom edge of the screen while it is open, so
  // the shell drops the bottom nav instead of parking it under the keys.
  const setKeyboardOpen = useChromeStore((state) => state.setKeyboardOpen);
  useEffect(() => {
    setKeyboardOpen(keyboardActive);
    return () => setKeyboardOpen(false);
  }, [keyboardActive, setKeyboardOpen]);
  const audioItems = useMemo(
    () =>
      libraryItems.flatMap((entry) =>
        entry.kind === 'audio' && !entry.flags.vault && !entry.flags.hidden && entry.sourcePath
          ? [{ id: entry.id, title: entry.title, uri: entry.sourcePath }]
          : [],
      ),
    [libraryItems],
  );
  const corpus = useMemo(
    () =>
      libraryItems
        .filter((entry) =>
          entry.kind === 'note' && !entry.flags.vault && !entry.flags.hidden && typeof entry.metadata.deletedAt !== 'number',
        )
        .map((entry) => `${entry.title}\n${bodyOf(entry)}`)
        .join('\n'),
    [libraryItems],
  );
  const alarmSound = normalizeAlarmSound(item.metadata.alarmSoundUri);
  const privateSound = libraryItems.some(
    (entry) => entry.kind === 'audio' && (entry.flags.vault || entry.flags.hidden) && entry.sourcePath === alarmSound,
  );
  const unknownSound =
    alarmSound && alarmSound !== ALARM_SOUND_NONE && !privateSound && !audioItems.some((audio) => audio.uri === alarmSound)
      ? alarmSound
      : undefined;

  const openReminder = () => {
    setMenuOpen(false);
    setReminderInput(datetimeLocalValue(reminderAt ?? Date.now() + 60 * 60 * 1000));
    setReminderOpen(true);
    if (alarmSound && alarmSound !== ALARM_SOUND_NONE) {
      alarmSoundRef.current = alarmSound;
      const metaDuration = typeof item.metadata.duration === 'number' ? item.metadata.duration : 0;
      const storedStart = typeof item.metadata.alarmSoundStart === 'number' ? item.metadata.alarmSoundStart : 0;
      const storedEnd = typeof item.metadata.alarmSoundEnd === 'number' ? item.metadata.alarmSoundEnd : metaDuration;
      setAlarmDuration(metaDuration);
      setAlarmPortion(clampPortion(storedStart, storedEnd, metaDuration));
      setAlarmPrepareError(null);
      void loadPreview(alarmSound).then((loaded) => {
        if (alarmSoundRef.current !== alarmSound || !loaded) return;
        setAlarmDuration(loaded.duration);
        setAlarmPortion((current) =>
          clampPortion(current.start, current.end || loaded.duration, loaded.duration),
        );
      });
    } else {
      alarmSoundRef.current = null;
    }
  };

  /** Asks the native side to snapshot the chosen audio/portion into private storage. */
  const prepareAlarmSound = (uri: string, portion: { start: number; end: number }, duration: number) => {
    const { prepareSound: prepare } = getPlatform().alarm;
    if (!prepare) return;
    const portioned = portion.start > 0.01 || (duration > 0 && portion.end < duration - 0.05);
    setAlarmPreparing(true);
    setAlarmPrepareError(null);
    prepare({
      id: item.id,
      uri,
      startMs: portioned ? Math.round(portion.start * 1000) : 0,
      endMs: portioned && duration > 0 ? Math.round(portion.end * 1000) : 0,
    })
      .then((snapshot) => {
        onChangeAlarmSound({
          uri,
          file: snapshot.uri,
          start: portioned ? portion.start : null,
          end: portioned ? portion.end : null,
        });
        setAlarmPrepareError(null);
      })
      .catch((error: unknown) => {
        // Keep the raw selection; the default tone still rings if it fails too.
        onChangeAlarmSound({ uri, file: null, start: null, end: null });
        setAlarmPrepareError(error instanceof Error ? error.message : 'Could not prepare this alarm sound.');
      })
      .finally(() => setAlarmPreparing(false));
  };

  const chooseAlarmSound = (value: string) => {
    stopPreview();
    setAlarmPreviewing(false);
    if (prepareTimer.current) clearTimeout(prepareTimer.current);
    if (!value || value === ALARM_SOUND_NONE) {
      alarmSoundRef.current = null;
      setAlarmDuration(0);
      setAlarmPortion({ start: 0, end: 0 });
      setAlarmPreparing(false);
      setAlarmPrepareError(null);
      void getPlatform().alarm.clearSound?.(item.id).catch(() => undefined);
      onChangeAlarmSound(undefined);
      return;
    }
    alarmSoundRef.current = value;
    onChangeAlarmSound({ uri: value, file: null, start: null, end: null });
    void (async () => {
      const loaded = await loadPreview(value);
      if (alarmSoundRef.current !== value) return;
      if (!loaded) {
        setAlarmDuration(0);
        setAlarmPortion({ start: 0, end: 0 });
        setAlarmPrepareError('Could not audition this file; it may still ring unprepared.');
        return;
      }
      setAlarmDuration(loaded.duration);
      const portion = clampPortion(0, loaded.duration, loaded.duration);
      setAlarmPortion(portion);
      prepareAlarmSound(value, portion, loaded.duration);
    })();
  };

  const moveAlarmPortion = (start: number, end: number) => {
    const portion = clampPortion(start, end, alarmDuration);
    setAlarmPortion(portion);
    if (alarmPreviewing) playPreview(portion.start, portion.end);
    if (prepareTimer.current) clearTimeout(prepareTimer.current);
    prepareTimer.current = setTimeout(() => {
      if (alarmSoundRef.current) prepareAlarmSound(alarmSoundRef.current, portion, alarmDuration);
    }, 600);
  };

  const toggleAlarmPreview = () => {
    if (alarmPreviewing) {
      stopPreview();
      setAlarmPreviewing(false);
      return;
    }
    playPreview(alarmPortion.start, alarmPortion.end);
    setAlarmPreviewing(true);
  };

  useEffect(() => {
    if (reminderOpen) return;
    stopPreview();
    setAlarmPreviewing(false);
    if (prepareTimer.current) clearTimeout(prepareTimer.current);
  }, [reminderOpen]);
  useEffect(() => () => releasePreview(), []);

  const saveReminder = () => {
    const at = Date.parse(reminderInput);
    if (!Number.isFinite(at)) return;
    onChangeReminder(at);
    setReminderOpen(false);
  };

  const clearReminder = () => {
    onChangeReminder(undefined);
    setReminderOpen(false);
  };

  const emitText = (next: string) => {
    textRef.current = next;
    setText(next);
    onChangeBody(next);
  };

  const syncCaret = () => {
    const element = textareaRef.current;
    if (!element) return;
    caretRef.current = element.selectionStart;
    setCaret({ line: lineAtOffset(textRef.current, element.selectionStart), offset: element.selectionStart });
  };

  const currentState = (): TextState => {
    const element = textareaRef.current;
    return {
      text: textRef.current,
      start: element?.selectionStart ?? textRef.current.length,
      end: element?.selectionEnd ?? textRef.current.length,
    };
  };

  const applyEdit = (edit: TextEdit) => {
    emitText(edit.text);
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(edit.start, edit.end);
      syncCaret();
    });
  };

  const replaceFromKeyboard = (result: { text: string; caret: number }) => {
    emitText(result.text);
    caretRef.current = result.caret;
    setCaret({ line: lineAtOffset(result.text, result.caret), offset: result.caret });
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(result.caret, result.caret);
    });
  };

  const insertFromKeyboard = (key: string) => {
    replaceFromKeyboard(insertKey(textRef.current, caretRef.current, key));
  };

  const suggestFromKeyboard = (word: string) => {
    const context = contextAt(textRef.current, caretRef.current);
    const base = caretRef.current - context.prefix.length;
    const nextText = `${textRef.current.slice(0, base)}${word} ${textRef.current.slice(caretRef.current)}`;
    replaceFromKeyboard({ text: nextText, caret: base + word.length + 1 });
  };

  const backspaceFromKeyboard = () => {
    const state: TextState = { text: textRef.current, start: caretRef.current, end: caretRef.current };
    const edit = backspaceKey(state);
    replaceFromKeyboard(edit ? { text: edit.text, caret: edit.start } : deleteAt(state.text, caretRef.current));
  };

  const enterFromKeyboard = () => {
    const state: TextState = { text: textRef.current, start: caretRef.current, end: caretRef.current };
    const edit = enterKey(state);
    replaceFromKeyboard({
      text: edit?.text ?? `${state.text}\n`,
      caret: edit ? edit.start : caretRef.current + 1,
    });
  };

  const moveFromKeyboard = (delta: number) => {
    const next = moveByChar(textRef.current, caretRef.current, delta);
    caretRef.current = next;
    setCaret({ line: lineAtOffset(textRef.current, next), offset: next });
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(next, next);
    });
  };

  const keyboardPanel = keyboardActive ? (
    <OnScreenKeyboard
      getText={() => textRef.current}
      getCaret={() => caretRef.current}
      corpus={corpus}
      position={keyboardPosition}
      split={splitKeyboard}
      onInsert={insertFromKeyboard}
      onSuggest={suggestFromKeyboard}
      onBackspace={backspaceFromKeyboard}
      onEnter={enterFromKeyboard}
      onMove={moveFromKeyboard}
    />
  ) : null;

  const selectFind = (offset: number) => {
    const element = textareaRef.current;
    if (!element || !findQuery) return;
    element.focus();
    element.setSelectionRange(offset, offset + findQuery.length);
    setFindOffset(offset);
    const rank = positionsRef.current.indexOf(offset);
    setFindActive(rank >= 0 ? rank + 1 : 0);
    syncCaret();
  };

  const stepFind = (direction: 1 | -1) => {
    const positions = positionsRef.current;
    if (positions.length === 0) return;
    const current = positions.indexOf(findOffset);
    const next = current === -1 ? 0 : (current + direction + positions.length) % positions.length;
    selectFind(positions[next]);
  };

  useEffect(() => {
    if (!findOpen || !findQuery) return;
    const positions = findPositions(textRef.current, findQuery);
    const first = positions[0];
    if (first === undefined) return;
    const element = textareaRef.current;
    if (!element) return;
    element.focus();
    element.setSelectionRange(first, first + findQuery.length);
    setFindOffset(first);
    setFindActive(1);
    setCaret({ line: lineAtOffset(textRef.current, first), offset: first });
  }, [findOpen, findQuery]);

  useEffect(() => {
    if (findOpen) findRef.current?.focus();
  }, [findOpen]);

  const applySlash = (id: string) => {
    const type = SLASH_BLOCK[id];
    setSlash(null);
    if (!type) return;
    applyEdit(applyBlockType(currentState(), type));
  };

  const insertAtCaret = (insert: string) => {
    const element = textareaRef.current;
    const start = element?.selectionStart ?? textRef.current.length;
    const end = element?.selectionEnd ?? textRef.current.length;
    const next = `${textRef.current.slice(0, start)}${insert}${textRef.current.slice(end)}`;
    applyEdit({ text: next, start: start + insert.length, end: start + insert.length });
  };

  const addTag = () => {
    const tag = tagInput.trim().replace(/^#/, '');
    setTagInput('');
    if (!tag || !/^[A-Za-z][\w/-]*$/.test(tag)) return;
    if (tags.includes(tag)) return;
    if (mode === 'preview') setMode('write');
    insertAtCaret(`#${tag} `);
  };

  const toggleTask = (line: number) => {
    emitText(toggleTaskAtLine(textRef.current, line));
  };

  const execCommand = (command: string) => {
    const element = textareaRef.current;
    if (!element) return;
    element.focus();
    document.execCommand(command);
    emitText(element.value);
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    emitText(value);
    const query = slashQueryAt(value, event.target.selectionStart);
    setSlash(query !== null ? { query, index: 0 } : null);
    setCaret({ line: lineAtOffset(value, event.target.selectionStart), offset: event.target.selectionStart });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const element = event.currentTarget;
    const state: TextState = { text: textRef.current, start: element.selectionStart, end: element.selectionEnd };
    const mod = event.metaKey || event.ctrlKey;

    if (slash) {
      const items = filterSlashItems(SLASH_ITEMS, slash.query);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSlash({ ...slash, index: (slash.index + 1) % Math.max(1, items.length) });
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSlash({ ...slash, index: (slash.index - 1 + items.length) % Math.max(1, items.length) });
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const selected = items[slash.index] ?? items[0];
        if (selected) applySlash(selected.id);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setSlash(null);
        return;
      }
      if (event.key === ' ') {
        setSlash(null);
        return;
      }
    }

    if (mod) {
      const key = event.key.toLowerCase();
      if (key === 'b') {
        event.preventDefault();
        applyEdit(wrapSelection(state, '**'));
        return;
      }
      if (key === 'i') {
        event.preventDefault();
        applyEdit(wrapSelection(state, '_'));
        return;
      }
      if (key === 'x' && event.shiftKey) {
        event.preventDefault();
        applyEdit(wrapSelection(state, '~~'));
        return;
      }
      if (key === 'k') {
        event.preventDefault();
        applyEdit(applyBlockType(state, 'link'));
        return;
      }
      if (event.altKey && ALT_BLOCKS[key]) {
        event.preventDefault();
        applyEdit(applyBlockType(state, ALT_BLOCKS[key]));
        return;
      }
      if (key === 'f' && event.shiftKey) {
        event.preventDefault();
        setFindOpen(true);
        return;
      }
      if (key === 'd' && event.shiftKey) {
        event.preventDefault();
        setMode((current) => (current === 'write' ? 'preview' : 'write'));
        return;
      }
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      const edit = tabKey(state, event.shiftKey);
      if (edit) applyEdit(edit);
      return;
    }
    if (event.key === 'Enter') {
      const edit = enterKey(state);
      if (edit) {
        event.preventDefault();
        applyEdit(edit);
      }
      return;
    }
    if (event.key === 'Backspace') {
      const edit = backspaceKey(state);
      if (edit) {
        event.preventDefault();
        applyEdit(edit);
      }
      return;
    }
    if (event.key === ' ') {
      const edit = spaceShortcut(state);
      if (edit) {
        event.preventDefault();
        applyEdit(edit);
      }
      return;
    }
    if (event.key === '*' || event.key === '_' || event.key === '`' || event.key === '~') {
      const edit = autoPair(state, event.key);
      if (edit) {
        event.preventDefault();
        applyEdit(edit);
      }
    }
  };

  const toolbarButton = (label: string, icon: ReactNode, onClick: () => void) => (
    <IconButton label={label} icon={icon} size="lg" onClick={onClick} />
  );

return (
    <div
      className={`relative flex h-full min-h-0 bg-[var(--og-bg)] ${splitKeyboard ? 'flex-row' : 'flex-col'}`}
      style={noteThemeStyle(theme)}
    >
      {keyboardPanel && keyboardPosition === 'left' ? keyboardPanel : null}
      <div className="flex min-h-0 min-w-0 w-full flex-1 flex-col">
      {focusMode ? (
        <div className="flex flex-none items-center justify-between gap-3 px-4 py-3">
          <span className="truncate font-mono text-[11px] text-[var(--og-muted-2)]">
            Focus · {item.title}
          </span>
          <button
            type="button"
            onClick={onToggleFocus}
            className="flex flex-none items-center gap-1.5 rounded-full border border-[var(--og-border)] bg-[var(--og-surface)] px-3 py-1.5 text-xs font-medium text-[var(--og-text-2)] shadow-[var(--og-shadow)]"
          >
            <X size={13} /> Exit
          </button>
        </div>
      ) : (
        <header className="flex flex-none flex-col gap-2 border-b border-[var(--og-border)] px-4 py-3">
          <div className="flex items-center gap-1.5">
            {compact && <IconButton label="Back to notes" icon={<ArrowLeft size={17} />} onClick={onBack} />}
            <input
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                onChangeTitle(event.target.value);
              }}
              placeholder="Untitled note"
              aria-label="Note title"
              className="min-w-0 flex-1 bg-transparent font-ui text-lg font-semibold tracking-[-0.02em] text-[var(--og-text)] outline-none focus-visible:outline-none placeholder:text-[var(--og-muted-2)]"
            />
            <IconButton
              label={item.flags.pinned ? 'Unpin note' : 'Pin note'}
              icon={<Pin size={16} fill={item.flags.pinned ? 'currentColor' : 'none'} />}
              active={item.flags.pinned}
              toggle
              onClick={onTogglePin}
            />
          </div>
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            <div className="flex flex-none rounded-[var(--r-md)] border border-[var(--og-border)] bg-[var(--og-surface-2)] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setMode('write')}
                aria-pressed={mode === 'write'}
                className={clsx(
                  'rounded-[var(--r-sm)] px-2.5 py-1.5 transition-colors',
                  mode === 'write'
                    ? 'bg-[var(--og-surface)] text-[var(--og-text)] shadow-sm'
                    : 'text-[var(--og-muted)] hover:text-[var(--og-text)]',
                )}
              >
                Write
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                aria-pressed={mode === 'preview'}
                className={clsx(
                  'rounded-[var(--r-sm)] px-2.5 py-1.5 transition-colors',
                  mode === 'preview'
                    ? 'bg-[var(--og-surface)] text-[var(--og-text)] shadow-sm'
                    : 'text-[var(--og-muted)] hover:text-[var(--og-text)]',
                )}
              >
                Preview
              </button>
            </div>
            {!compact && (
              <>
                <IconButton label="Focus mode (⌘D)" icon={<Focus size={16} />} onClick={onToggleFocus} active={focusMode} toggle />
                <IconButton
                  label={keyboardActive ? 'Hide on-screen keyboard' : 'On-screen keyboard'}
                  icon={<Keyboard size={16} />}
                  active={keyboardActive}
                  toggle
                  onClick={() => void updateKeyboard({ enabled: !keyboard.enabled }).catch(() => undefined)}
                />
              </>
            )}
            {onChangeDrawing && (
              <IconButton
                label={drawing.length ? 'Edit sketch' : 'Add sketch'}
                icon={<PenLine size={16} />}
                active={drawing.length > 0}
                toggle
                onClick={() => setSketchOpen(true)}
              />
            )}
            <span ref={paletteRef} className="inline-flex flex-none">
              <IconButton label="Note background" icon={<Palette size={16} />} onClick={() => setThemeOpen((open) => !open)} active={themeOpen} toggle />
            </span>
            <Popover
              anchor={paletteRef}
              open={themeOpen}
              onClose={() => setThemeOpen(false)}
              className="og-pop w-44 overflow-hidden rounded-[var(--r-md)] border border-[var(--og-border)] bg-[var(--og-surface)] py-1 shadow-[var(--og-shadow)]"
            >
                    {NOTE_THEMES.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className="menu-item"
                        aria-pressed={theme.id === option.id}
                        onClick={() => {
                          setThemeOpen(false);
                          onChangeBackground(option.id);
                        }}
                      >
                        <span
                          className="h-4 w-4 flex-none rounded-full border border-[var(--og-border)]"
                          style={{ background: option.swatch }}
                        />
                        {option.label}
                      </button>
                    ))}
            </Popover>
            <span ref={menuRef} className="inline-flex flex-none">
              <IconButton
                label="More actions"
                icon={<MoreVertical size={17} />}
                active={menuOpen}
                toggle
                onClick={() => setMenuOpen((open) => !open)}
              />
            </span>
            <Popover
              anchor={menuRef}
              open={menuOpen}
              onClose={() => setMenuOpen(false)}
              className="og-pop w-48 overflow-hidden rounded-[var(--r-md)] border border-[var(--og-border)] bg-[var(--og-surface)] py-1 shadow-[var(--og-shadow)]"
            >
                    {compact && (
                      <>
                        <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); onToggleFocus(); }}>
                          <Focus size={14} /> Focus mode
                        </button>
                        <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); void updateKeyboard({ enabled: !keyboard.enabled }).catch(() => undefined); }}>
                          <Keyboard size={14} /> {keyboard.enabled ? 'Hide keyboard' : 'On-screen keyboard'}
                        </button>
                      </>
                    )}
                    <button type="button" className="menu-item" onClick={openReminder}>
                      <Bell size={14} />
                      {reminderAt !== null ? `Remind me · ${formatReminderTime(reminderAt)}` : 'Remind me…'}
                    </button>
                    <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); onDaily(); }}>
                      <Calendar size={14} /> Daily note
                    </button>
                    <button
                      type="button"
                      className="menu-item"
                      onClick={() => {
                        setMenuOpen(false);
                        insertAtCaret('\n- [ ] ');
                      }}
                    >
                      <ListChecks size={14} /> Insert checklist
                    </button>
                    <button
                      type="button"
                      className="menu-item"
                      onClick={() => {
                        setMenuOpen(false);
                        insertAtCaret(
                          '\n## Meeting notes\n\n**Attendees:** \n\n**Agenda**\n- \n\n**Decisions**\n- \n\n**Actions**\n- [ ] ',
                        );
                      }}
                    >
                      <Users size={14} /> Meeting template
                    </button>
                    <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); onShare(); }}>
                      <Share2 size={14} /> Share note
                    </button>
                    <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); onExport(); }}>
                      <Code size={14} /> Export Markdown
                    </button>
                    <button type="button" className="menu-item text-[var(--og-danger)]" onClick={() => { setMenuOpen(false); onDelete(); }}>
                      <Trash2 size={14} /> Delete note
                    </button>
            </Popover>
            <Popover
              anchor={menuRef}
              open={reminderOpen}
              onClose={() => setReminderOpen(false)}
              role="dialog"
              className="og-pop w-72 rounded-[var(--r-md)] border border-[var(--og-border)] bg-[var(--og-surface)] p-2 shadow-[var(--og-shadow)]"
            >
                    <label className="mb-2 flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wide text-[var(--og-muted-2)]">
                      Reminder time
                      <input
                        type="datetime-local"
                        value={reminderInput}
                        onChange={(event) => setReminderInput(event.target.value)}
                        className="w-full rounded-[var(--r-sm)] border border-[var(--og-border)] bg-[var(--og-surface-2)] px-2 py-1.5 text-xs font-sans normal-case tracking-normal text-[var(--og-text)] outline-none"
                      />
                    </label>
                    <label className="mb-2 flex flex-col gap-1 font-mono text-[10px] uppercase tracking-wide text-[var(--og-muted-2)]">
                      Sound
                      <select
                        value={alarmSound ?? ''}
                        onChange={(event) => chooseAlarmSound(event.target.value)}
                        className="w-full rounded-[var(--r-sm)] border border-[var(--og-border)] bg-[var(--og-surface-2)] px-2 py-1.5 text-xs font-sans normal-case tracking-normal text-[var(--og-text)] outline-none"
                      >
                        <option value="">Default alarm tone</option>
                        <option value={ALARM_SOUND_NONE}>None</option>
                        {unknownSound !== undefined && <option value={unknownSound}>{unknownSound}</option>}
                        {audioItems.map((audio) => (
                          <option key={audio.id} value={audio.uri}>
                            {audio.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    {alarmSound && alarmSound !== ALARM_SOUND_NONE && alarmDuration > 0 && (
                      <div className="mb-2 flex flex-col gap-1.5 rounded-[var(--r-sm)] border border-[var(--og-border)] bg-[var(--og-surface-2)] p-2">
                        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wide text-[var(--og-muted-2)]">
                          <span>
                            {formatSeconds(alarmPortion.start)}–{formatSeconds(alarmPortion.end)} of{' '}
                            {formatSeconds(alarmDuration)}
                          </span>
                          <button
                            type="button"
                            onClick={toggleAlarmPreview}
                            className="flex items-center gap-1 rounded-[var(--r-sm)] border border-[var(--og-border)] px-1.5 py-0.5 text-[10px] normal-case tracking-normal text-[var(--og-text)]"
                          >
                            {alarmPreviewing ? <Square size={11} /> : <Play size={11} />}
                            {alarmPreviewing ? 'Stop' : 'Preview'}
                          </button>
                        </div>
                        <label className="flex flex-col gap-0.5">
                          <span className="font-mono text-[10px] uppercase tracking-wide text-[var(--og-muted-2)]">
                            From
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={alarmDuration}
                            step={0.5}
                            value={alarmPortion.start}
                            onChange={(event) => moveAlarmPortion(Number(event.target.value), alarmPortion.end)}
                            className="w-full accent-[var(--og-accent)]"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="font-mono text-[10px] uppercase tracking-wide text-[var(--og-muted-2)]">
                            To
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={alarmDuration}
                            step={0.5}
                            value={alarmPortion.end}
                            onChange={(event) => moveAlarmPortion(alarmPortion.start, Number(event.target.value))}
                            className="w-full accent-[var(--og-accent)]"
                          />
                        </label>
                        {(alarmPortion.start > 0.01 || alarmPortion.end < alarmDuration - 0.05) && (
                          <button
                            type="button"
                            onClick={() => moveAlarmPortion(0, alarmDuration)}
                            className="self-start text-[10px] normal-case text-[var(--og-muted-2)] underline underline-offset-2"
                          >
                            Use whole track
                          </button>
                        )}
                      </div>
                    )}
                    <p className="mb-1.5 text-[10px] text-[var(--og-muted-2)]">
                      {alarmPreparing
                        ? 'Preparing your alarm sound…'
                        : alarmPrepareError
                          ? alarmPrepareError
                          : alarmSound && alarmSound !== ALARM_SOUND_NONE
                            ? 'Rings with this selection even after a restart.'
                            : 'Rings on this device, even when OG is closed.'}
                    </p>
                    <div className="flex gap-1.5">
                      <button type="button" className="btn-primary flex-1 justify-center px-2 py-1.5 text-xs" onClick={saveReminder}>
                        Set reminder
                      </button>
                      <button type="button" className="btn-secondary flex-1 justify-center px-2 py-1.5 text-xs" onClick={clearReminder}>
                        Clear
                      </button>
                    </div>
            </Popover>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {tags.map((tag) => (
              <TagChip
                key={tag}
                tag={tag}
                onClick={() => onTagClick(tag)}
                onRemove={() => emitText(removeTagToken(textRef.current, tag))}
                title={`Filter by #${tag}`}
              />
            ))}
            <input
              value={tagInput}
              onChange={(event) => setTagInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addTag();
                }
              }}
              onBlur={addTag}
              list="og-note-tags"
              placeholder="+ tag"
              aria-label="Add tag"
              className="w-16 rounded-[var(--r-full)] border border-dashed border-[var(--og-border)] bg-transparent px-2 py-0.5 font-mono text-[11px] text-[var(--og-text-2)] outline-none placeholder:text-[var(--og-muted-2)] focus:border-[var(--og-accent)]"
            />
            <datalist id="og-note-tags">
              {allTags.map((tag) => (
                <option key={tag} value={tag} />
              ))}
            </datalist>
          </div>
        </header>
      )}

      {findOpen && (
        <div className="flex flex-none items-center gap-1.5 border-b border-[var(--og-border)] bg-[var(--og-surface)] px-4 py-1.5">
          <Search size={14} className="flex-none text-[var(--og-muted-2)]" />
          <input
            ref={findRef}
            value={findQuery}
            onChange={(event) => setFindQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setFindOpen(false);
                textareaRef.current?.focus();
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                stepFind(event.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Find in note"
            aria-label="Find in note"
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--og-text)] outline-none placeholder:text-[var(--og-muted-2)]"
          />
          <span className="flex-none font-mono text-[11px] tabular-nums text-[var(--og-muted-2)]">
            {findQuery ? `${findActive}/${positionsRef.current.length}` : ''}
          </span>
          <IconButton label="Previous match" icon={<ChevronDown size={15} className="rotate-90" />} size="sm" onClick={() => stepFind(-1)} />
          <IconButton label="Next match" icon={<ChevronDown size={15} className="-rotate-90" />} size="sm" onClick={() => stepFind(1)} />
          <IconButton
            label="Close find"
            icon={<X size={15} />}
            size="sm"
            onClick={() => {
              setFindOpen(false);
              textareaRef.current?.focus();
            }}
          />
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[680px] px-5 py-5">
          {mode === 'write' ? (
            <textarea
              ref={textareaRef}
              value={text}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              onSelect={syncCaret}
              onClick={syncCaret}
              onKeyUp={syncCaret}
              placeholder={EDITOR_PLACEHOLDER}
              aria-label="Note body"
              spellCheck
              readOnly={keyboardActive}
              onBeforeInput={(event) => {
                if (keyboardActive) event.preventDefault();
              }}
              className="og-editor-textarea min-h-[60vh]"
            />
          ) : (
            <MarkdownView
              text={text}
              activeLine={caret.line}
              activeOffset={caret.offset}
              dimmed={focusMode}
              focusScope={focusScope}
              onToggleTask={toggleTask}
              onTagClick={onTagClick}
              onWikiClick={onOpenWiki}
            />
          )}
          {mode === 'preview' && backlinks.length > 0 && (
            <section aria-label="Linked mentions" className="mt-8 border-t border-[var(--og-border)] pt-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--og-muted-2)]">
                Linked mentions · {backlinks.length}
              </p>
              <ul className="mt-2 space-y-1.5">
                {backlinks.map((link) => (
                  <li key={link.id}>
                    <button
                      type="button"
                      onClick={() => onOpenBacklink?.(link.id)}
                      className="w-full rounded-[var(--r-sm)] border border-[var(--og-border)] bg-[var(--og-surface-2)] px-3 py-2 text-left transition-colors hover:border-[var(--og-border-2)]"
                    >
                      <span className="block truncate text-sm font-medium">{link.title}</span>
                      {link.excerpt && (
                        <span className="mt-0.5 line-clamp-2 block text-xs text-[var(--og-muted)]">{link.excerpt}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Attachments and the sketch live inside the scrolling body. Kept
              above it they ate the whole phone viewport and left no room to
              write text. */}
          {!sketchOpen && drawing.length > 0 && (
            <SketchPreview strokes={drawing} onEdit={() => setSketchOpen(true)} />
          )}
          <NoteAttachments
            attachments={normalizeAttachments(item.metadata.attachments)}
            onChange={onChangeAttachments}
          />
        </div>
        {slash && mode === 'write' && (
          <div className="absolute left-5 top-3 z-20 w-72">
            <SlashMenu
              query={slash.query}
              items={SLASH_ITEMS}
              index={slash.index}
              onSelect={applySlash}
              onHover={(index) => setSlash((current) => (current ? { ...current, index } : current))}
              onClose={() => setSlash(null)}
            />
          </div>
        )}
      </div>

      {mode === 'write' && !focusMode && (
        <div
          role="toolbar"
          aria-label="Formatting"
          className="flex flex-none gap-0.5 overflow-x-auto border-t border-[var(--og-border)] px-4 py-1.5"
        >
          {toolbarButton('Bold (⌘B)', <Bold size={16} />, () => applyEdit(wrapSelection(currentState(), '**')))}
          {toolbarButton('Italic (⌘I)', <Italic size={16} />, () => applyEdit(wrapSelection(currentState(), '_')))}
          {toolbarButton('Strikethrough (⌘⇧X)', <Strikethrough size={16} />, () => applyEdit(wrapSelection(currentState(), '~~')))}
          {toolbarButton('Heading (⌘⌥1)', <Heading size={16} />, () => applyEdit(applyBlockType(currentState(), 'h1')))}
          {toolbarButton('Task (⌘⌥4)', <ListChecks size={16} />, () => applyEdit(applyBlockType(currentState(), 'task')))}
          {toolbarButton('Bullet (⌘⌥5)', <List size={16} />, () => applyEdit(applyBlockType(currentState(), 'bullet')))}
          {toolbarButton('Numbered', <ListOrdered size={16} />, () => applyEdit(applyBlockType(currentState(), 'numbered')))}
          {toolbarButton('Quote (⌘⌥6)', <Quote size={16} />, () => applyEdit(applyBlockType(currentState(), 'quote')))}
          {toolbarButton('Code', <Code size={16} />, () => applyEdit(applyBlockType(currentState(), 'code')))}
          {toolbarButton('Link (⌘K)', <Link2 size={16} />, () => applyEdit(applyBlockType(currentState(), 'link')))}
          {toolbarButton('Divider', <Minus size={16} />, () => applyEdit(applyBlockType(currentState(), 'divider')))}
          <div className="mx-1 w-px flex-none bg-[var(--og-border)]" />
          {toolbarButton('Undo', <Undo2 size={16} />, () => execCommand('undo'))}
          {toolbarButton('Redo', <Redo2 size={16} />, () => execCommand('redo'))}
        </div>
      )}

      {focusMode && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2">
          <div className="pointer-events-auto flex rounded-full border border-[var(--og-border)] bg-[var(--og-surface)] p-1 shadow-[var(--og-shadow)]">
            {SCOPES.map((scope) => (
              <button
                key={scope}
                type="button"
                onClick={() => onScopeChange(scope)}
                aria-pressed={focusScope === scope}
                className={clsx(
                  'rounded-full px-3 py-1.5 text-xs font-medium capitalize transition-colors',
                  focusScope === scope
                    ? 'bg-[var(--og-accent-soft)] text-[var(--og-accent-ink)]'
                    : 'text-[var(--og-muted)] hover:text-[var(--og-text)]',
                )}
              >
                {scope}
              </button>
            ))}
          </div>
        </div>
      )}

      {!focusMode && (
        <footer className="flex flex-none items-center gap-3 border-t border-[var(--og-border)] px-4 py-2 font-mono text-[11px] text-[var(--og-muted-2)]">
          <span>
            {saving ? 'Saving…' : savedAt ? `Saved locally · ${formatTime(savedAt)}` : 'Saved locally'}
          </span>
          <span className="ml-auto tabular-nums">
            {words} words · {readingTime(words)} min read
          </span>
        </footer>
      )}
      </div>
      {keyboardPanel && keyboardPosition === 'right' ? keyboardPanel : null}
      {sketchOpen && onChangeDrawing ? (
        <WhiteboardCanvas strokes={drawing} onChange={onChangeDrawing} onDone={() => setSketchOpen(false)} />
      ) : null}
    </div>
  );
}
