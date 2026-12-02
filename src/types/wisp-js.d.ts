declare module '@mercuryworkshop/wisp-js/server' {
  import type { IncomingMessage } from 'node:http';
  import type { Duplex } from 'node:stream';

  interface WispServer {
    /** Completes the WebSocket upgrade and turns it into a Wisp tunnel. */
    routeRequest(request: IncomingMessage, socket: Duplex, head: Buffer): void;
    parse_real_ip(headers: Record<string, string | undefined>, clientIp?: string): string;
    options: Record<string, unknown>;
  }

  export const server: WispServer;
  export const logging: {
    DEBUG: number;
    INFO: number;
    WARN: number;
    ERROR: number;
    NONE: number;
    set_level(level: number): void;
  };
}
