// Contrato da API local do Prospector III 560 (v1).
// Este arquivo é a referência para o firmware: o simulador e o aparelho real
// devem responder exatamente com estes formatos. Ver docs/API_LOCAL.md.

export type Modo = 'piscina' | 'boiler' | 'termostato';
export type Escopo = 'cliente' | 'instalador';
export type Display = 'sempre' | 'temporizado';

export interface InfoResposta {
  id: string; // ex.: PRS-7K2F-9QXM (público, também anunciado via mDNS)
  modelo: string; // "Prospector III 560"
  firmware: string;
  api: 1;
  nonce: string; // desafio de pareamento, hex, válido por 60 s e uso único
}

export interface PairEtiquetaPedido {
  metodo: 'etiqueta';
  nonce: string;
  clientNonce: string;
  prova: string; // HMAC-SHA256(chave, "pair|id|nonce|clientNonce"), hex
  celular: string; // nome amigável do celular, só para o histórico
}

export interface PairPinPedido {
  metodo: 'pin';
  nonce: string;
  pin: string; // 6 dígitos mostrados no display
  celular: string;
}

export interface PairResposta {
  token: string; // 32 bytes hex. O aparelho guarda só o SHA-256 dele.
  escopo: Escopo;
  provaAparelho?: string; // só no método etiqueta: HMAC(chave, "device|id|clientNonce|nonce")
}

export type MotivoBomba =
  | 'diferencial' // S1 - S2 >= diferencial liga
  | 'diferencial_baixo' // S1 - S2 <= diferencial desliga
  | 'aguardando' // dentro da faixa de histerese, mantém estado
  | 'temp_max' // reservatório chegou na temperatura máxima
  | 'antigelo' // coletor <= 4 °C
  | 'alivio' // coletor superaquecido com reservatório no máximo
  | 'manual'
  | 'termostato_aquecendo'
  | 'termostato_ok'
  | 'falha_sensor';

export type CodigoAlerta = 'falha_s1' | 'falha_s2' | 'antigelo' | 'alivio' | 'manual_ativo';

export interface Alerta {
  codigo: CodigoAlerta;
  nivel: 'info' | 'atencao' | 'falha';
}

export interface StatusResposta {
  s1: number | null; // °C, null = sensor em falha (aberto ou curto)
  s2: number | null;
  bomba: boolean;
  motivo: MotivoBomba;
  modo: Modo;
  tempMax: number; // do modo atual
  difLiga: number;
  difDesliga: number;
  manual: { ligada: boolean; ate: number } | null; // ate = epoch ms
  alertas: Alerta[];
  rssi: number; // dBm
  agora: number; // epoch ms do aparelho
}

export interface ConfigResposta {
  modo: Modo;
  tempMax: Record<Modo, number>;
  difLiga: number;
  difDesliga: number;
  display: Display;
}

export type ConfigPedido = Partial<{
  modo: Modo;
  tempMax: Partial<Record<Modo, number>>;
  difLiga: number;
  difDesliga: number;
  display: Display;
}>;

export interface BombaPedido {
  acao: 'ligar' | 'desligar' | 'auto';
  minutos?: 15 | 30 | 60;
}

export interface Evento {
  em: number;
  tipo: string;
  texto: string;
}

export interface DiagnosticoResposta {
  firmware: string;
  intervencoes: number;
  sensores: { s1: 'ok' | 'aberto'; s2: 'ok' | 'aberto' };
  rele: 'ok';
  rssi: number;
  celulares: { celular: string; escopo: Escopo; desde: number; esteCelular: boolean }[];
  eventos: Evento[];
}

export interface Erro {
  erro:
    | 'credencial_invalida'
    | 'bloqueado'
    | 'nao_autorizado'
    | 'proibido'
    | 'fora_da_faixa'
    | 'nao_encontrado'
    | 'pedido_invalido';
  detalhe?: string;
  ate?: number; // em "bloqueado": até quando
}

// Faixas do manual técnico (REV3.1). Validadas no app e de novo no firmware.
export const FAIXAS = {
  tempMax: {
    piscina: { min: 10, max: 37, padrao: 30 },
    boiler: { min: 10, max: 70, padrao: 50 },
    termostato: { min: 20, max: 90, padrao: 50 },
  },
  difLiga: { min: 2, max: 10, padrao: 8 },
  difDesliga: { min: 2, max: 8, padrao: 4 },
} as const;

// Quem pode alterar cada campo de configuração.
export const PERMISSOES: Record<keyof ConfigResposta, Escopo[]> = {
  modo: ['cliente', 'instalador'],
  tempMax: ['cliente', 'instalador'],
  difLiga: ['instalador'],
  difDesliga: ['instalador'],
  display: ['instalador'],
};

export const NOME_MODO: Record<Modo, string> = {
  piscina: 'Piscina',
  boiler: 'Boiler',
  termostato: 'Termostato',
};
