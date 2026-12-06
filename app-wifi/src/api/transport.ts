// Transporte: como o app chega ao aparelho.
//  - HttpTransport: aparelho real na rede local (http://<ip>)
//  - SimTransport: aparelho simulado dentro do próprio app (demonstração)
// Os dois falam exatamente o mesmo contrato (contract.ts).

export type Metodo = 'GET' | 'POST' | 'PUT';

export interface Resposta {
  status: number;
  body: unknown;
}

export interface Transport {
  request(metodo: Metodo, rota: string, body?: unknown, token?: string): Promise<Resposta>;
}

export class SemConexao extends Error {
  constructor() {
    super('Sem comunicação com o aparelho');
  }
}

// Registro das chamadas, mostrado no painel do simulador.
export interface LinhaLog {
  em: number;
  metodo: Metodo;
  rota: string;
  status: number | 'offline';
  aparelho: string;
}

const log: LinhaLog[] = [];
const ouvintes = new Set<() => void>();
export const apiLog = {
  linhas: () => log,
  ouvir(f: () => void) {
    ouvintes.add(f);
    return () => ouvintes.delete(f);
  },
  add(l: LinhaLog) {
    log.unshift(l);
    if (log.length > 40) log.pop();
    ouvintes.forEach((f) => f());
  },
};

export class HttpTransport implements Transport {
  constructor(private base: string) {}
  async request(metodo: Metodo, rota: string, body?: unknown, token?: string): Promise<Resposta> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    try {
      const r = await fetch(this.base.replace(/\/$/, '') + rota, {
        method: metodo,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
      const txt = await r.text();
      apiLog.add({ em: Date.now(), metodo, rota, status: r.status, aparelho: this.base });
      return { status: r.status, body: txt ? JSON.parse(txt) : null };
    } catch {
      apiLog.add({ em: Date.now(), metodo, rota, status: 'offline', aparelho: this.base });
      throw new SemConexao();
    } finally {
      clearTimeout(t);
    }
  }
}

// Interface mínima que o aparelho simulado implementa.
export interface AparelhoSimulado {
  id: string;
  online(): boolean;
  atender(metodo: Metodo, rota: string, body: unknown, token?: string): Promise<Resposta>;
}

export class SimTransport implements Transport {
  constructor(private obter: () => AparelhoSimulado | undefined) {}
  async request(metodo: Metodo, rota: string, body?: unknown, token?: string): Promise<Resposta> {
    await new Promise((r) => setTimeout(r, 120 + Math.random() * 180)); // latência de Wi-Fi
    const ap = this.obter();
    if (!ap || !ap.online()) {
      apiLog.add({ em: Date.now(), metodo, rota, status: 'offline', aparelho: ap?.id ?? '?' });
      throw new SemConexao();
    }
    // Ida e volta em JSON, como numa rede de verdade.
    const res = await ap.atender(metodo, rota, body === undefined ? undefined : JSON.parse(JSON.stringify(body)), token);
    apiLog.add({ em: Date.now(), metodo, rota, status: res.status, aparelho: ap.id });
    return { status: res.status, body: JSON.parse(JSON.stringify(res.body ?? null)) };
  }
}
