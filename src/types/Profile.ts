export const PROFILE_AVATARS = [
  { id: 'aurora', label: 'Aurora', icon: 'sparkles', background: '#e8e1f6', foreground: '#66528d' },
  { id: 'moss', label: 'Moss', icon: 'leaf', background: '#dce9dd', foreground: '#4d7453' },
  { id: 'ember', label: 'Ember', icon: 'sun', background: '#f4dfd4', foreground: '#9b5b40' },
  { id: 'tide', label: 'Tide', icon: 'waves', background: '#d9eaed', foreground: '#437984' },
  { id: 'petal', label: 'Petal', icon: 'flower', background: '#f2e0e9', foreground: '#985e7c' },
  { id: 'orbit', label: 'Orbit', icon: 'orbit', background: '#e4e6f2', foreground: '#5d6387' },
  { id: 'dune', label: 'Dune', icon: 'mountain', background: '#ece4d8', foreground: '#7c674d' },
  { id: 'night', label: 'Night', icon: 'moon', background: '#dce1ec', foreground: '#4d5d80' },
] as const;

export type ProfileAvatarId = (typeof PROFILE_AVATARS)[number]['id'];

export interface LocalProfile {
  id: 'local-profile';
  displayName: string;
  avatarId: ProfileAvatarId;
}

export function isProfileAvatarId(value: unknown): value is ProfileAvatarId {
  return PROFILE_AVATARS.some((avatar) => avatar.id === value);
}
