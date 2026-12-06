// Aparelhos pareados neste celular. Fica só no celular (sem conta, sem nuvem).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ClienteAparelho, ErroApi } from './api/client';
import type { Escopo, StatusResposta } from './api/contract';
import { HttpTransport, SemConexao, SimTransport, type Transport } from './api/transport';
import { simulador } from './sim/registry';

export type Origem = { tipo: 'sim' } | { tipo: 'http'; url: string };

export interface Pareado {
  id: string;
  nome: string;
  token: string;
  escopo: Escopo;
  origem: Origem;
  desde: number;
}

const CHAVE = 'prospector-app-v1';
let pareados: Pareado[] = [];
const ouvintes = new Set<() => void>();

try {
  const raw = localStorage.getItem(CHAVE);
  if (raw) pareados = JSON.parse(raw);
} catch {
  pareados = [];
}

function gravar(nova: Pareado[]) {
  pareados = nova;
  try {
    localStorage.setItem(CHAVE, JSON.stringify(pareados));
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  ouvintes.forEach((f) => f());
}

export const loja = {
  lista: () => pareados,
  obter: (id: string) => pareados.find((p) => p.id === id),
  salvar(p: Pareado) {
    gravar([...pareados.filter((x) => x.id !== p.id), p]);
  },
  renomear(id: string, nome: string) {
    gravar(pareados.map((p) => (p.id === id ? { ...p, nome } : p)));
  },
  remover(id: string) {
    gravar(pareados.filter((p) => p.id !== id));
  },
  ouvir(f: () => void) {
    ouvintes.add(f);
    return () => {
      ouvintes.delete(f);
    };
  },
};

export function usePareados() {
  return useSyncExternalStore(loja.ouvir, loja.lista);
}

export function transporte(id: string, origem: Origem): Transport {
  return origem.tipo === 'http' ? new HttpTransport(origem.url) : new SimTransport(() => simulador.obter(id));
}

export function cliente(p: Pareado) {
  return new ClienteAparelho(transporte(p.id, p.origem), p.token);
}

export function nomeDoCelular(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Celular Android';
  return 'Navegador';
}

export interface EstadoStatus {
  status: StatusResposta | null;
  offline: boolean;
  revogado: boolean;
  ultima: number | null; // quando chegou a última leitura
}

// Consulta o status a cada 2 s enquanto a tela estiver aberta.
export function useStatus(p: Pareado | undefined, intervalo = 2000) {
  const [e, setE] = useState<EstadoStatus>({ status: null, offline: false, revogado: false, ultima: null });
  const [tique, setTique] = useState(0);

  useEffect(() => {
    if (!p) return;
    let ativo = true;
    const c = cliente(p);
    let timer: ReturnType<typeof setTimeout>;
    const buscar = async () => {
      try {
        const s = await c.status();
        if (ativo) setE({ status: s, offline: false, revogado: false, ultima: Date.now() });
      } catch (err) {
        if (!ativo) return;
        if (err instanceof SemConexao) setE((x) => ({ ...x, offline: true }));
        else if (err instanceof ErroApi && err.status === 401) setE((x) => ({ ...x, revogado: true }));
      }
      if (ativo) timer = setTimeout(buscar, intervalo);
    };
    buscar();
    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [p?.id, p?.token, intervalo, tique]);

  return { ...e, atualizar: () => setTique((t) => t + 1) };
}

// Pequeno canal entre o painel do simulador e o app (ex.: "simular leitura do QR").
type Msg = { tipo: 'qr'; texto: string } | { tipo: 'abrir_sim' };
const canais = new Set<(m: Msg) => void>();
export const canal = {
  emitir: (m: Msg) => canais.forEach((f) => f(m)),
  ouvir(f: (m: Msg) => void) {
    canais.add(f);
    return () => {
      canais.delete(f);
    };
  },
};
