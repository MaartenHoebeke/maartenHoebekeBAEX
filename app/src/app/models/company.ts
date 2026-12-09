export interface Company {
  id: string;
  name: string;
  vatNumber: string;
  contactEmail: string;
  createdAt: string;
  roomCount?: number;
  clientCount?: number;
  badgeOwnerCount?: number;
}
