import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Menu, StickyNote } from 'lucide-react';
import { MODULES } from '../config/appModules';
import { useOgStore, type Module } from '../store/useOgStore';
import { useAuthStore } from '../store/useAuthStore';
import { notifyRootChanged, setRootBack } from '../services/backNavigation';
import { useProfileStore } from '../store/useProfileStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useChromeStore } from '../store/useChromeStore';
import { ModuleView } from '../modules/ModuleView';
import { PlayerSurface } from './player/PlayerSurface';
import { StickyNotesPanel } from './notes/StickyNotesPanel';
import { ProfileAvatar } from './profile/ProfileAvatar';
import { ProfileDialog } from './profile/ProfileDialog';
import { ShareSheet } from './share/ShareSheet';
import { WelcomeBack } from './WelcomeBack';
import { hasFullscreenOverlay } from '../services/fullscreenOverlay';

const availableModules = MODULES.filter(({ id }) => ['home', 'notes', 'files', 'projects', 'music', 'movies'].includes(id));

function Navigation({
  currentModule,
  onSelect,
  className,
  itemClassName = 'min-h-12 gap-3 px-3 text-sm',
  activeClassName = 'bg-accent-soft text-accent-ink',
  style,
}: {
  currentModule: Module;
  onSelect: (module: Module) => void;
  className: string;
  itemClassName?: string;
  activeClassName?: string;
  style?: CSSProperties;
}) {
  return (
    <nav aria-label="Primary navigation" className={className} style={style}>
      {availableModules.map((module) => (
        <button
          key={module.id}
          type="button"
          onClick={() => onSelect(module.id)}
          aria-current={currentModule === module.id ? 'page' : undefined}
          className={`og-press flex items-center rounded-xl font-medium ${
            itemClassName
          } ${
            currentModule === module.id
              ? activeClassName
              : 'text-muted hover:bg-hover hover:text-text'
          }`}
        >
          <span
            aria-hidden="true"
            className={`flex transition-transform duration-300 ${
              currentModule === module.id ? 'scale-110' : 'scale-100'
            }`}
          >
            {module.icon}
          </span>
          <span className="max-w-full truncate">{module.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function Shell() {
  const currentModule = useOgStore((s) => s.currentModule);
  const setModule = useOgStore((s) => s.setModule);
  const currentLabel = MODULES.find(({ id }) => id === currentModule)?.label ?? 'Notes';
  const [profileOpen, setProfileOpen] = useState(false);
  const [stickyOpen, setStickyOpen] = useState(false);
  const currentIndex = MODULES.findIndex(({ id }) => id === currentModule);
  useEffect(() => {
    setRootBack({
      canGoBack: () => useOgStore.getState().currentModule !== 'home',
      goBack: () => useOgStore.getState().setModule('home'),
    });
    return () => setRootBack(null);
  }, []);
  useEffect(() => {
    notifyRootChanged();
  }, [currentModule]);
  const previousIndex = useRef(currentIndex);
  const movingBack = currentIndex < previousIndex.current;
  useEffect(() => {
    previousIndex.current = currentIndex;
  }, [currentIndex]);
  const profile = useProfileStore((s) => s.profile);
  const savingProfile = useProfileStore((s) => s.saving);
  const profileError = useProfileStore((s) => s.error);
  const loadProfile = useProfileStore((s) => s.load);
  const saveProfile = useProfileStore((s) => s.save);

  useEffect(() => {
    void loadProfile().catch(() => undefined);
  }, [loadProfile]);

  // Fullscreen sheets/sketches cover the phone, so the bottom nav would waste
  // space and overlap their content. Watch for them and collapse into a single
  // floating restore button. The user can tap it to bring the nav back even
  // while the overlay is open.
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [navExpanded, setNavExpanded] = useState(false);
  const immersiveSection = currentModule === 'music' || currentModule === 'movies';
  // The note editor (and its in-app keyboard) needs the bottom edge of the
  // screen, so the nav disappears entirely instead of crowding its toolbar.
  const keyboardOpen = useChromeStore((state) => state.keyboardOpen);
  const noteEditorOpen = useChromeStore((state) => state.noteEditorOpen);
  const navHidden = keyboardOpen || noteEditorOpen;
  const navCollapsed = (fullscreenOpen || immersiveSection) && !navExpanded && !navHidden;
  const hasMiniPlayer = usePlayerStore((state) => Boolean(state.current));

  useEffect(() => {
    document.body.dataset.navCollapsed = navCollapsed ? 'true' : 'false';
    return () => { delete document.body.dataset.navCollapsed; };
  }, [navCollapsed]);

  useEffect(() => {
    const update = () => setFullscreenOpen(hasFullscreenOverlay(document));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'role'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!fullscreenOpen && !immersiveSection) setNavExpanded(false);
  }, [fullscreenOpen, immersiveSection]);

  const openProfile = useCallback(() => setProfileOpen(true), []);
  const openSettings = useCallback(() => {
    setProfileOpen(false);
    setModule('settings');
  }, [setModule]);
  const logout = useCallback(() => {
    setProfileOpen(false);
    useAuthStore.getState().logout();
  }, []);

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden bg-bg text-text md:flex-row"
      style={{
        paddingTop: 'var(--safe-area-top)',
        paddingLeft: 'var(--safe-area-left)',
        paddingRight: 'var(--safe-area-right)',
      }}
    >
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-4 md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          {currentModule === 'home' && (
            <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent)] text-[11px] font-bold tracking-[-0.05em] text-[#f4f1e8]">
              OG
            </span>
          )}
          <h1 className="truncate text-lg font-semibold tracking-[-0.01em]">{currentLabel}</h1>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setStickyOpen(true)}
            aria-label="Open sticky notes"
            title="Sticky notes"
            className="grid size-11 items-center justify-center rounded-xl text-[var(--accent-notes)] hover:bg-hover"
          >
            <StickyNote aria-hidden="true" size={19} />
          </button>
          <button
            type="button"
            onClick={openProfile}
            aria-label="Open profile"
            title="Open profile and settings"
            className="flex size-11 items-center justify-center rounded-xl hover:bg-hover"
          >
            <ProfileAvatar avatarId={profile.avatarId} size="sm" />
          </button>
        </div>
      </header>
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface px-3 py-4 md:flex">
        <div className="flex h-12 items-center gap-2.5 px-3">
          <span className="grid size-8 place-items-center rounded-[10px] bg-[var(--accent)] text-[13px] font-bold tracking-[-0.06em] text-[#f4f1e8]">
            OG
          </span>
          <span className="text-sm font-semibold tracking-[0.14em] text-[var(--muted)]">LIBRARY</span>
        </div>
        <Navigation currentModule={currentModule} onSelect={setModule} className="mt-4 flex flex-col gap-1" />
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="hidden min-h-14 shrink-0 items-center justify-between border-b border-border px-6 md:flex">
          <h1 className="text-base font-semibold">{currentLabel}</h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStickyOpen(true)}
              aria-label="Open sticky notes"
              className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-muted hover:bg-hover hover:text-text"
            >
              <StickyNote aria-hidden="true" size={17} /> Sticky notes
            </button>
            <button
              type="button"
              onClick={openProfile}
              aria-label="Open profile"
              className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-muted hover:bg-hover hover:text-text"
            >
              <ProfileAvatar avatarId={profile.avatarId} size="sm" />
              <span>{profile.displayName || 'Profile'}</span>
            </button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-hidden">
          <div key={currentModule} className={`og-view-in h-full ${movingBack ? 'og-view-in--back' : ''}`}>
            <ModuleView
              onOpenProfile={openProfile}
              onOpenStickyNotes={() => setStickyOpen(true)}
            />
          </div>
        </main>
        <PlayerSurface insetBottom={navCollapsed || navHidden} />
        {navHidden ? null : navCollapsed ? (
          // With the nav collapsed the mini player owns the bottom edge, so the
          // restore bubble sits above it instead of on top of it.
          <button
            type="button"
            onClick={() => setNavExpanded(true)}
            aria-label="Show navigation"
            title="Show navigation"
            className="og-press fixed right-3 z-[90] grid size-12 place-items-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-lg md:hidden"
            style={{ bottom: hasMiniPlayer ? 'calc(var(--safe-area-bottom) + 84px)' : 'calc(var(--safe-area-bottom) + 16px)' }}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        ) : (
          <div
            className={`shrink-0 px-3 pt-1 md:hidden ${fullscreenOpen ? 'relative z-30' : ''}`}
            style={{ paddingBottom: 'calc(var(--safe-area-bottom) + 8px)' }}
          >
            <Navigation
              currentModule={currentModule}
              onSelect={setModule}
              className="flex items-stretch gap-0.5 rounded-2xl border border-border bg-surface/95 p-1.5 shadow-[0_10px_30px_-16px_rgba(0,0,0,0.35)] backdrop-blur md:hidden"
              itemClassName="min-h-14 min-w-0 flex-1 flex-col justify-center gap-1 px-0.5 py-1.5 text-[11px]"
            />
          </div>
        )}
      </div>
      {stickyOpen && (
        <StickyNotesPanel open={stickyOpen} onClose={() => setStickyOpen(false)} />
      )}
      {profileOpen && (
        <ProfileDialog
          profile={profile}
          saving={savingProfile}
          error={profileError}
          onSave={saveProfile}
          onLogout={logout}
          onOpenSettings={openSettings}
          onClose={() => setProfileOpen(false)}
        />
      )}
      <ShareSheet />
      <WelcomeBack />
    </div>
  );
}
