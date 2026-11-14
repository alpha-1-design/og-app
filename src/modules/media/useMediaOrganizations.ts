import { useEffect } from 'react';
import { useStore, type StoreApi } from 'zustand';
import { useMediaOrganizationStore, type MediaOrganizationState } from '../../store/useMediaOrganizationStore';

export function useMediaOrganizations(store: StoreApi<MediaOrganizationState> = useMediaOrganizationStore) {
  const organizations = useStore(store, (state) => state.organizations);
  const initialized = useStore(store, (state) => state.initialized);
  const initialize = useStore(store, (state) => state.initialize);
  const create = useStore(store, (state) => state.create);
  const remove = useStore(store, (state) => state.remove);
  const error = useStore(store, (state) => state.error);

  useEffect(() => {
    if (!initialized && typeof indexedDB !== 'undefined') void initialize().catch(() => undefined);
  }, [initialize, initialized]);

  return { organizations, create, remove, error };
}
