export type SecurityLevel = 'standard' | 'high' | 'critical';

export interface ServerRoom {
  id: string;
  hallId: string;
  companyId: string;
  name: string;
  rackCount: number;
  securityLevel: SecurityLevel;
  createdAt: string;
  hallName?: string | null;
  floor?: string | null;
  datacenterId?: string | null;
  datacenterCode?: string | null;
  datacenterName?: string | null;
  companyName?: string | null;
}
