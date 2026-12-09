export interface RealtimeEvent {
  topic: 'system' | 'badgeowners' | 'clients' | 'companies' | 'infrastructure' | 'users' | 'scans';
  action: string;
  meta: Record<string, unknown>;
  timestamp: string;
}
