import type { HttpService } from '../types';
import { invoke } from './core';

/** CORS-free HTTP through Rust (ureq + rustls). 4xx/5xx resolve normally; transport errors reject. */
export class TauriHttp implements HttpService {
  request(o: { url: string; method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number }) {
    return invoke<{ status: number; headers: Record<string, string>; body: string }>('http_request', {
      options: { url: o.url, method: o.method, headers: o.headers, body: o.body, timeoutMs: o.timeoutMs },
    });
  }
}
