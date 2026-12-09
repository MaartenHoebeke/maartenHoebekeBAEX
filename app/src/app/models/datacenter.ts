import { Hall } from './hall';

export interface Datacenter {
  id: string;
  code: string;
  name: string;
  location: string;
  createdAt: string;
  halls?: Hall[];
}
