export interface NoteContext { path: string; content: string }
export type PermissionMode = 'review' | 'yolo';
export interface ModelPreferences { model:string; efforts:Record<string,string> }
export interface Proposal { id: string; path: string; before: string | null; after: string; baseHash: string | null; explanation: string; status: 'pending' | 'applied' | 'rejected'; permissionMode?:PermissionMode; requestId?:string }
export interface Message { id: string; role: 'user' | 'assistant' | 'system'; text: string; attachments?: string[] }
export interface SessionSummary { id: string; title: string; status: string; updated: number }
export interface Session extends SessionSummary { revision: number; messages: Message[]; proposals: Proposal[]; activities: {id: string; tool: string; detail: string}[] }
export interface ServerInfo { protocol: number; authenticated: boolean; authType: string | null; vault: string; models: {id: string; name: string; isDefault: boolean; efforts: string[]}[] }
export interface UsageWindow { usedPercent:number; windowDurationMins:number|null; resetsAt:number|null }
export interface Usage { checkedAt:number; limits:{id:string;name:string;windows:UsageWindow[]}[] }
export interface TurnInput { requestId: string; text: string; context: NoteContext[]; model?: string; effort?: string; permissionMode?:PermissionMode }
export interface Api {
  usage():Promise<Usage>;
  info(): Promise<ServerInfo>; list(): Promise<SessionSummary[]>; create(): Promise<Session>;
  get(id: string, revision?: number): Promise<Session | null>; turn(id: string, input: TurnInput): Promise<Session>;
  cancel(id: string): Promise<void>; decide(id: string, proposal: string, decision: 'applied' | 'rejected'): Promise<Session>;
}
