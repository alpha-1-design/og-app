import { useState } from 'react';
import { Clapperboard, Music2 } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { mediaArtwork } from './metadata';

interface MediaArtworkProps {
  item: OgItem;
  shape?: 'square' | 'poster';
}

export function MediaArtwork({ item, shape = 'square' }: MediaArtworkProps) {
  const [failed, setFailed] = useState(false);
  const artwork = mediaArtwork(item);
  const Icon = item.kind === 'video' ? Clapperboard : Music2;

  return (
    <div className={`relative overflow-hidden rounded-lg bg-[var(--surface-2)] ${shape === 'poster' ? 'aspect-[2/3]' : 'aspect-square'}`}>
      {artwork && !failed ? (
        <img src={artwork} alt="" aria-hidden="true" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center"
          style={{ background: 'linear-gradient(145deg, var(--surface-3), var(--surface))' }}
        >
          <Icon size={shape === 'poster' ? 34 : 28} strokeWidth={1.5} className={item.kind === 'video' ? 'text-[var(--accent-movies)]' : 'text-[var(--accent-music)]'} />
        </div>
      )}
    </div>
  );
}
