export interface Playlist {
  id: string;
  name: string;
  /** Item ids in play order. Missing items are skipped, never resurrected. */
  itemIds: string[];
  createdAt: number;
  updatedAt: number;
}
