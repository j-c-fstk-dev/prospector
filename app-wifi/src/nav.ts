import type { Origem } from './store';

export type Aba = 'painel' | 'alertas' | 'ajustes';

export type Tela =
  | { t: 'inicio' }
  | { t: 'lista' }
  | { t: 'escanear' }
  | { t: 'codigo' }
  | { t: 'conectar'; id: string; codigo: string; origem: Origem }
  | { t: 'inst_buscar' }
  | { t: 'inst_pin'; id: string; origem: Origem }
  | { t: 'ip' }
  | { t: 'aparelho'; id: string; aba: Aba }
  | { t: 'manual'; id: string }
  | { t: 'diagnostico'; id: string };

export interface Nav {
  ir: (t: Tela) => void;
  voltar: () => void;
  substituir: (t: Tela) => void;
  raiz: (t?: Tela) => void; // volta à lista (ou início) e opcionalmente abre uma tela
}
