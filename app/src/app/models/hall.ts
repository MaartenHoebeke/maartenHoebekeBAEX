import { ServerRoom } from './server-room';

export interface Hall {
  id: string;
  datacenterId: string;
  name: string;
  floor: string;
  createdAt: string;
  rooms?: ServerRoom[];
}
