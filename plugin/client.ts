import type { Api,Session,SessionSummary,ServerInfo,TurnInput,Usage } from '../shared/types';
export type Transport = (url: string, method: string, body?: string) => Promise<{status:number;json:unknown}>;
export class ApiError extends Error {
  constructor(message:string,public status:number){super(message);this.name='ApiError';}
}
export function validateServer(value: string): string {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash) throw new Error('Enter a server address without credentials, query parameters or a fragment.');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) throw new Error('The server requires HTTPS.');
  return url.toString().replace(/\/$/,'');
}
export class BridgeClient implements Api {
  constructor(private base: string, private transport: Transport) { this.base = validateServer(base); }
  private async call<T>(path: string, body?: unknown): Promise<T> {
    const r = await this.transport(this.base + '/v1' + path,body === undefined ? 'GET' : 'POST',body === undefined ? undefined : JSON.stringify(body));
    if (r.status === 204) return null as T;
    if (r.status < 200 || r.status >= 300) throw new ApiError((r.json as {error?:string})?.error ?? `Server error ${r.status}`,r.status);
    return r.json as T;
  }
  info() { return this.call<ServerInfo>('/info'); }
  usage() { return this.call<Usage>('/usage'); }
  list() { return this.call<SessionSummary[]>('/sessions'); }
  create() { return this.call<Session>('/sessions',{}); }
  get(id: string,revision?: number) { return this.call<Session|null>(`/sessions/${id}${revision === undefined ? '' : '?after='+revision}`); }
  turn(id: string,input: TurnInput) { return this.call<Session>(`/sessions/${id}/turns`,input); }
  async cancel(id: string) { await this.call(`/sessions/${id}/cancel`,{}); }
  decide(id: string,proposal: string,decision: 'applied'|'rejected') { return this.call<Session>(`/sessions/${id}/proposals/${proposal}`,{decision}); }
}
