export type MediaOrganizationKind = 'space' | 'collection' | 'category';

export interface MediaOrganization {
  id: string;
  name: string;
  kind: MediaOrganizationKind;
  createdAt: number;
}
