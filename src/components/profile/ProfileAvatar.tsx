import { Flower2, Leaf, Moon, Mountain, Orbit, Sparkles, Sun, Waves } from 'lucide-react';
import { PROFILE_AVATARS, type ProfileAvatarId } from '../../types/Profile';

const ICONS = {
  sparkles: Sparkles,
  leaf: Leaf,
  sun: Sun,
  waves: Waves,
  flower: Flower2,
  orbit: Orbit,
  mountain: Mountain,
  moon: Moon,
};

export function ProfileAvatar({ avatarId, size = 'md' }: { avatarId: ProfileAvatarId; size?: 'sm' | 'md' | 'lg' }) {
  const avatar = PROFILE_AVATARS.find((item) => item.id === avatarId) ?? PROFILE_AVATARS[0];
  const Icon = ICONS[avatar.icon];
  const sizeClass = size === 'lg' ? 'size-16' : size === 'sm' ? 'size-9' : 'size-11';
  const iconSize = size === 'lg' ? 30 : size === 'sm' ? 18 : 22;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full ring-1 ring-black/5 ${sizeClass}`}
      style={{ background: `radial-gradient(circle at 30% 25%, #fff8, transparent 42%), ${avatar.background}`, color: avatar.foreground }}
    >
      <Icon size={iconSize} strokeWidth={1.7} />
    </span>
  );
}
