import type { ReactNode } from 'react';
import { Folder, FolderKanban, Home, StickyNote, Music, Clapperboard, Search, Lock, Settings } from 'lucide-react';
import type { Module } from '../store/useOgStore';

export const MODULES: { id: Module; label: string; icon: ReactNode }[] = [
  { id: 'home', label: 'Home', icon: <Home size={18} /> },
  { id: 'notes', label: 'Notes', icon: <StickyNote size={18} /> },
  { id: 'files', label: 'Files', icon: <Folder size={18} /> },
  { id: 'projects', label: 'Projects', icon: <FolderKanban size={18} /> },
  { id: 'music', label: 'Music', icon: <Music size={18} /> },
  { id: 'movies', label: 'Movies', icon: <Clapperboard size={18} /> },
  { id: 'search', label: 'Search', icon: <Search size={18} /> },
  { id: 'vault', label: 'Vault', icon: <Lock size={18} /> },
  { id: 'settings', label: 'Settings', icon: <Settings size={18} /> },
];
