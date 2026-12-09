import { Badge } from './badge';
import { ServerRoom } from './server-room';

export interface BadgeOwner {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  role: 'badgeowner';
  companyId: string;
  companyName: string | null;
  createdAt: string;
  updatedAt: string;
  badge: Badge | null;
  roomIds: string[];
  rooms: ServerRoom[];
}
