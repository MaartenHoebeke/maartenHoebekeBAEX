export type UserRole = 'superadmin' | 'noc_admin' | 'security' | 'client' | 'badgeowner';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phone: string;
  companyId: string | null;
  companyName: string | null;
  createdAt: string;
  updatedAt: string;
}
