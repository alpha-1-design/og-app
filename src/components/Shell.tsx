import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Menu, StickyNote } from 'lucide-react';
import { MODULES } from '../config/appModules';
import { useOgStore, type Module } from '../store/useOgStore';
import { useAuthStore } from '../store/useAuthStore';
import { notifyRootChanged, setRootBack } from '../services/backNavigation';
import { hasNativeViewTransitions, navigateToModule } from '../services/viewTransition';
import { useProfileStore } from '../store/useProfileStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useChromeStore } from '../store/useChromeStore';
import { ModuleView } from '../modules/ModuleView';
import { PlayerSurface } from './player/PlayerSurface';
import { StickyNotesPanel } from './notes/StickyNotesPanel';
import { ProfileAvatar } from './profile/ProfileAvatar';
import { ProfileDialog } from './profile/ProfileDialog';
import { ShareSheet } from './share/ShareSheet';
import { NearbyPanel } from '../modules/nearby/NearbyPanel';
import { WelcomeBack } from './WelcomeBack';
import { hasFullscreenOverlay, hasModalSheet } from '../services/fullscreenOverlay';
import { BrandMark } from './BrandMark';

const availableModules = MODULES.filter(({ id }) => ['home', 'notes', 'files', 'music', 'movies'].includes(id));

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
  const currentLabel = MODULES.find(({ id }) => id === currentModule)?.label ?? 'Notes';
  const [profileOpen, setProfileOpen] = useState(false);
  const [stickyOpen, setStickyOpen] = useState(false);
  useEffect(() => {
    setRootBack({
      canGoBack: () => useOgStore.getState().currentModule !== 'home',
      goBack: () => navigateToModule('home'),
    });
    return () => setRootBack(null);
  }, []);
  useEffect(() => {
    notifyRootChanged();
  }, [currentModule]);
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
  const [modalOpen, setModalOpen] = useState(false);
  const [navExpanded, setNavExpanded] = useState(false);
  const immersiveSection = currentModule === 'music' || currentModule === 'movies';
  // The note editor (and its in-app keyboard) needs the bottom edge of the
  // screen, so the nav disappears entirely instead of crowding its toolbar.
  const keyboardOpen = useChromeStore((state) => state.keyboardOpen);
  const noteEditorOpen = useChromeStore((state) => state.noteEditorOpen);
  const navHidden = keyboardOpen || noteEditorOpen;
  const navCollapsed = (fullscreenOpen || immersiveSection) && !navExpanded && !navHidden;
  // A modal sheet owns the whole screen. The floating restore menu must not
  // float over it, so it is withheld until the sheet closes.
  const showRestore = navCollapsed && !modalOpen;
  const hasMiniPlayer = usePlayerStore((state) => Boolean(state.current));
  const playerExpanded = usePlayerStore((state) => state.expanded);

  // The title bar behaves like a phone file manager: it moves out of the way
  // as you scroll down a list and returns when you scroll back up. It follows
  // the user's gesture (wheel / touch), not scroll events: lists also move
  // themselves when they load or when the header changes their height, and
  // those programmatic jumps must not flicker the bar.
  const mainRef = useRef<HTMLElement>(null);
  const [headerHidden, setHeaderHidden] = useState(false);
  useEffect(() => setHeaderHidden(false), [currentModule]);
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return undefined;
    const busy = () => noteEditorOpen || keyboardOpen || modalOpen || fullscreenOpen || playerExpanded;
    // Find the scroller under the gesture. Modules own their scroll containers.
    const scrollTopOf = (target: EventTarget | null): number => {
      let node = target instanceof Element ? target : null;
      while (node && node !== main) {
        const overflow = getComputedStyle(node).overflowY;
        if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 4) {
          return node.scrollTop;
        }
        node = node.parentElement;
      }
      return main.scrollTop;
    };
    let touchY = 0;
    let touchDelta = 0;
    const onWheel = (event: WheelEvent) => {
      if (busy() || Math.abs(event.deltaY) < 3) return;
      setHeaderHidden(event.deltaY > 0 && scrollTopOf(event.target) > 8);
    };
    const onTouchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? 0;
      touchDelta = 0;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (busy()) return;
      const y = event.touches[0]?.clientY;
      if (y === undefined) return;
      touchDelta += touchY - y;
      touchY = y;
      if (Math.abs(touchDelta) < 12) return;
      // Finger moving up means the content moves down: hide the bar.
      setHeaderHidden(touchDelta > 0 && scrollTopOf(event.target) > 8);
      touchDelta = 0;
    };
    main.addEventListener('wheel', onWheel, { capture: true, passive: true });
    main.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    main.addEventListener('touchmove', onTouchMove, { capture: true, passive: true });
    return () => {
      main.removeEventListener('wheel', onWheel, true);
      main.removeEventListener('touchstart', onTouchStart, true);
      main.removeEventListener('touchmove', onTouchMove, true);
    };
  }, [noteEditorOpen, keyboardOpen, modalOpen, fullscreenOpen, playerExpanded]);

  useEffect(() => {
    document.body.dataset.navCollapsed = navCollapsed ? 'true' : 'false';
    return () => { delete document.body.dataset.navCollapsed; };
  }, [navCollapsed]);

  useEffect(() => {
    const update = () => {
      setFullscreenOpen(hasFullscreenOverlay(document));
      setModalOpen(hasModalSheet(document));
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'role', 'aria-modal', 'data-modal-sheet'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!fullscreenOpen && !immersiveSection) setNavExpanded(false);
  }, [fullscreenOpen, immersiveSection]);

  const openProfile = useCallback(() => setProfileOpen(true), []);
  const openSettings = useCallback(() => {
    setProfileOpen(false);
    navigateToModule('settings');
  }, []);
  const logout = useCallback(() => {
    setProfileOpen(false);
    useAuthStore.getState().logout();
  }, []);

  return (
    <div
      className="og-ambient flex h-full min-h-0 flex-col overflow-hidden bg-bg text-text md:flex-row"
      style={{
        paddingTop: 'var(--safe-area-top)',
        paddingLeft: 'var(--safe-area-left)',
        paddingRight: 'var(--safe-area-right)',
      }}
    >
      {/* The bar is clipped by a collapsing slot. A negative margin alone left
          the last few pixels of it parked inside the status-bar strip (phones
          reserve 24–48px there), so the title sat under the clock while the
          list scrolled underneath. Collapsing the slot removes the bar whole
          and keeps the list below the safe area. */}
      <div
        data-og-header={headerHidden ? 'hidden' : 'visible'}
        className={`shrink-0 overflow-hidden transition-[height] duration-[220ms] motion-reduce:transition-none md:hidden ${headerHidden ? 'h-0' : 'h-14'}`}
        style={{ transitionTimingFunction: 'var(--ease-fast-effects)' }}
      >
        <header
          className={`flex h-14 items-center justify-between gap-3 border-b border-border bg-bg px-4 transition-transform duration-[220ms] motion-reduce:transition-none ${headerHidden ? '-translate-y-full' : 'translate-y-0'}`}
        style={{ transitionTimingFunction: 'var(--ease-fast-effects)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {currentModule === 'home' && (
            <span className="block size-7 overflow-hidden rounded-lg">
              <BrandMark />
            </span>
          )}
          <h1 className="og-title-name truncate text-lg font-semibold tracking-[-0.01em]">{currentLabel}</h1>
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
      </div>
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface px-3 py-4 md:flex">
        <div className="flex h-12 items-center gap-2.5 px-3">
          <span className="block size-8 overflow-hidden rounded-[10px]">
            <BrandMark />
          </span>
          <span className="text-sm font-semibold tracking-[0.14em] text-[var(--muted)]">LIBRARY</span>
        </div>
        <Navigation currentModule={currentModule} onSelect={navigateToModule} className="mt-4 flex flex-col gap-1" />
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="hidden min-h-14 shrink-0 items-center justify-between border-b border-border px-6 md:flex">
          <h1 className="og-title-name text-base font-semibold">{currentLabel}</h1>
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
        <main ref={mainRef} className="min-h-0 flex-1 overflow-hidden">
          <div key={currentModule} className={`og-view-name h-full${hasNativeViewTransitions ? '' : ' og-view-in'}`}>
            <ModuleView
              onOpenProfile={openProfile}
              onOpenStickyNotes={() => setStickyOpen(true)}
            />
          </div>
        </main>
        <PlayerSurface insetBottom={navCollapsed || navHidden} />
        {navHidden ? null : showRestore ? (
          // With the nav collapsed the mini player owns the bottom edge, so the
          // restore bubble sits above it instead of on top of it.
          <button
            type="button"
            onClick={() => setNavExpanded(true)}
            aria-label="Show navigation"
            title="Show navigation"
            className="og-glass og-press fixed right-3 z-[90] grid size-12 place-items-center rounded-2xl text-[var(--text)] md:hidden"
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
              onSelect={navigateToModule}
              className="og-glass flex items-stretch gap-0.5 rounded-2xl p-1.5 md:hidden"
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
      <NearbyPanel />
      <WelcomeBack />
    </div>
  );
}
