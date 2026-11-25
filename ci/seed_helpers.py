"""Helpers for browser tests that need local media without shipping demo data
inside the app. Assets live in ci/assets and are copied into dist only for tests.
"""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent.parent
ASSETS = Path(__file__).resolve().parent / "assets"


def ensure_test_assets():
    target = ROOT / "dist" / "samples"
    if not ASSETS.exists():
        return
    target.mkdir(parents=True, exist_ok=True)
    for asset in ASSETS.iterdir():
        if asset.is_file():
            shutil.copy2(asset, target / asset.name)


SEED_JS = """async () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  const url = name => new URL('samples/' + name, document.baseURI).href;
  const mk = (id, kind, title, file, mime, extra={}) => ({
    id, kind, title, mime,
    size: 1024, blobKey: null, sourcePath: url(file),
    sourceDevice: 'E2E fixture', createdAt: now + extra.day * 86400000,
    modifiedAt: now + extra.day * 86400000,
    tags: ['fixture'], collections: [],
    flags: {pinned:false, hidden:false, vault:false},
    metadata: extra.metadata || {},
  });
  const items = [
    mk('e2e-track-1','audio','Midnight Loop','midnight-loop.wav','audio/wav',{
      day:1, metadata:{artist:'OG Studio', album:'Test Album', genres:['Ambient'], duration:32, year:2014, playCount:3, lastPlayedAt:now, downloadedFrom:'Fixture library'},
    }),
    mk('e2e-track-2','audio','Green Hour','green-hour.wav','audio/wav',{
      day:2, metadata:{artist:'OG Studio', album:'Test Album', genres:['Ambient'], duration:24, year:2022},
    }),
    mk('e2e-track-3','audio','Quiet Signal','quiet-signal.wav','audio/wav',{
      day:3, metadata:{artist:'OG Studio', album:'Test Album', genres:['Ambient'], duration:18, year:2018},
    }),
    mk('e2e-video-1','video','OG Motion Sample','og-motion.mp4','video/mp4',{
      day:4, metadata:{duration:12, year:2026, artwork:url('og-motion-poster.jpg')},
    }),
    mk('e2e-reader-1','document','Reader Fixture','reader-sample.pdf','application/pdf',{
      day:5, metadata:{},
    }),
  ];
  const q = indexedDB.open('og');
  const db = await new Promise((res, rej) => { q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.result); });
  const tx = db.transaction('library-items','readwrite');
  const store = tx.objectStore('library-items');
  items.forEach(item => store.put(item));
  await new Promise((res, rej) => { tx.oncomplete=res; tx.onerror=rej; });
  return items.length;
}"""


def seed_test_library(pg):
    """Insert fixture media directly into the local library for one browser context.

    Setup derives a PBKDF2 verifier before IndexedDB creates the library store.
    Wait for the store itself instead of assuming a fixed delay finished.
    """
    pg.wait_for_function(
        """() => new Promise((resolve) => {
          const request = indexedDB.open('og');
          request.onsuccess = () => {
            const db = request.result;
            resolve(db.objectStoreNames.contains('library-items'));
            db.close();
          };
          request.onerror = () => resolve(false);
        })""",
        timeout=20000,
    )
    return pg.evaluate(SEED_JS)
