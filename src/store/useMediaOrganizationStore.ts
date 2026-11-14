import { create } from 'zustand';
import { loadMediaOrganizations, removeMediaOrganization, saveMediaOrganization } from '../services/mediaOrganizationStorage';
import type { MediaOrganization, MediaOrganizationKind } from '../types/MediaOrganization';

interface OrganizationStorage {
  load: () => Promise<MediaOrganization[]>;
  save: (organization: MediaOrganization) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export interface MediaOrganizationState {
  organizations: MediaOrganization[];
  initialized: boolean;
  loading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  create: (name: string, kind: MediaOrganizationKind) => Promise<MediaOrganization>;
  remove: (id: string) => Promise<void>;
}

const storage: OrganizationStorage = {
  load: loadMediaOrganizations,
  save: saveMediaOrganization,
  remove: removeMediaOrganization,
};

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createMediaOrganizationStore(organizationStorage: OrganizationStorage = storage) {
  let initialization: Promise<void> | null = null;
  return create<MediaOrganizationState>()((set, get) => ({
    organizations: [],
    initialized: false,
    loading: false,
    error: null,
    initialize: () => {
      if (get().initialized) return Promise.resolve();
      if (initialization) return initialization;
      set({ loading: true, error: null });
      initialization = organizationStorage.load()
        .then((organizations) => set({ organizations, initialized: true }))
        .catch((error: unknown) => {
          set({ error: message(error) });
          throw error;
        })
        .finally(() => {
          initialization = null;
          set({ loading: false });
        });
      return initialization;
    },
    create: async (name, kind) => {
      const cleanName = name.trim();
      if (!cleanName) throw new Error('Enter a name.');
      if (get().organizations.some((organization) =>
        organization.kind === kind && organization.name.localeCompare(cleanName, undefined, { sensitivity: 'base' }) === 0,
      )) throw new Error(`A ${kind} with that name already exists.`);
      const organization: MediaOrganization = {
        id: globalThis.crypto?.randomUUID?.() ?? `org-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: cleanName,
        kind,
        createdAt: Date.now(),
      };
      set({ error: null });
      try {
        await organizationStorage.save(organization);
        set((state) => ({ organizations: [...state.organizations, organization] }));
        return organization;
      } catch (error) {
        set({ error: message(error) });
        throw error;
      }
    },
    remove: async (id) => {
      set({ error: null });
      try {
        await organizationStorage.remove(id);
        set((state) => ({ organizations: state.organizations.filter((organization) => organization.id !== id) }));
      } catch (error) {
        set({ error: message(error) });
        throw error;
      }
    },
  }));
}

export const useMediaOrganizationStore = createMediaOrganizationStore();
