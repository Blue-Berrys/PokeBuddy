// The types @agentherd/devices takes from AgentHerd's packages/core/src/device-store.ts. The phone does
// not install that package (ADR 0013). Compare them when the pinned commit changes.
declare module "@agentherd/core" {
  export interface HerdLink {
    server: string;
    herd: string;
    received: number;
    told?: string;
    removed?: boolean;
    removing?: string;
  }
  export interface KnownDevice {
    id: string;
    name: string;
    system: string;
    version: string;
    sign: string;
    seal: string;
    seen: number;
  }
  export interface OutMessage {
    id: string;
    to?: string;
    kind: string;
    body: Record<string, unknown>;
  }
}
