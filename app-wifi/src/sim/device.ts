// Aparelho simulado: implementa o contrato da API local e a lógica de controle
// do manual técnico (REV3.1). Serve de referência de comportamento para o firmware.

import {
  FAIXAS,
  NOME_MODO,
  PERMISSOES,
  type Alerta,
  type ConfigPedido,
  type ConfigResposta,
  type Erro,
  type Escopo,
  type Evento,
  type Modo,
  type MotivoBomba,
  type StatusResposta,
} from '../api/contract';
import { chaveDoCodigo, gerarCodigo, hmac, iguais, randomHex, sha256 } from '../api/crypto';
import type { AparelhoSimulado, Metodo, Resposta } from '../api/transport';

export type Cenario = 'sol_forte' | 'sol_fraco' | 'noite' | 'geada';

export const CENARIOS: Record<Cenario, { nome: string; amb: number; alvo: number }> = {
  sol_forte: { nome: 'Sol forte', amb: 30, alvo: 95 },
  sol_fraco: { nome: 'Nublado', amb: 22, alvo: 42 },
  noite: { nome: 'Noite', amb: 16, alvo: 16 },
  geada: { nome: 'Geada', amb: -4, alvo: -4 },
};

const FIRMWARE = '1.0.0-sim';
const LIMITE_ALIVIO: Record<Modo, number> = { piscina: 60, boiler: 80, termostato: 999 };
const HIST_TERMOSTATO = 4;
const MAX_FALHAS = 5;
const BLOQUEIO_MS = 10 * 60 * 1000;
const PIN_MS = 5 * 60 * 1000;

interface TokenSalvo {
  escopo: Escopo;
  celular: string;
  desde: number;
}

export interface EstadoSalvo {
  id: string;
  codigo: string;
  tokens: Record<string, TokenSalvo>;
  config: ConfigResposta;
  eventos: Evento[];
  intervencoes: number;
  s1: number;
  s2: number;
  cenario: Cenario;
}

const configFabrica = (modo: Modo = 'piscina'): ConfigResposta => ({
  modo,
  tempMax: {
    piscina: FAIXAS.tempMax.piscina.padrao,
    boiler: FAIXAS.tempMax.boiler.padrao,
    termostato: FAIXAS.tempMax.termostato.padrao,
  },
  difLiga: FAIXAS.difLiga.padrao,
  difDesliga: FAIXAS.difDesliga.padrao,
  display: 'temporizado',
});

const r = (status: number, body: unknown): Resposta => ({ status, body });
const erro = (status: number, e: Erro): Resposta => r(status, e);
const arred = (x: number) => Math.round(x * 10) / 10;

export class DispositivoSim implements AparelhoSimulado {
  id: string;
  codigo: string;
  tokens: Record<string, TokenSalvo>;
  config: ConfigResposta;
  eventos: Evento[];
  intervencoes: number;
  s1: number;
  s2: number;
  cenario: Cenario;

  // Estado volátil (some quando o aparelho é desligado)
  bomba = false;
  motivo: MotivoBomba = 'aguardando';
  manual: { ligada: boolean; ate: number } | null = null;
  wifiDesligado = false;
  falhaS1 = false;
  falhaS2 = false;
  pin: { valor: string; ate: number } | null = null;
  trocaPendente: number | null = null; // epoch ms em que o pedido expira
  rssi = -58;
  private antigelo = false;
  private alivio = false;
  private noMax = false;
  private difOn = false;
  private aquecendo = false;
  private nonces = new Map<string, number>();
  private falhas = 0;
  private bloqueadoAte = 0;
  private chaveCache: { codigo: string; chave: string } | null = null;

  constructor(s: EstadoSalvo, private aoMudar: () => void) {
    this.id = s.id;
    this.codigo = s.codigo;
    this.tokens = s.tokens;
    this.config = s.config;
    this.eventos = s.eventos;
    this.intervencoes = s.intervencoes;
    this.s1 = s.s1;
    this.s2 = s.s2;
    this.cenario = s.cenario;
    this.controlar();
  }

  static novo(id: string, modo: Modo, s1: number, s2: number, cenario: Cenario, aoMudar: () => void) {
    return new DispositivoSim(
      { id, codigo: gerarCodigo(), tokens: {}, config: configFabrica(modo), eventos: [], intervencoes: 0, s1, s2, cenario },
      aoMudar,
    );
  }

  salvar(): EstadoSalvo {
    const { id, codigo, tokens, config, eventos, intervencoes, s1, s2, cenario } = this;
    return { id, codigo, tokens, config, eventos, intervencoes, s1, s2, cenario };
  }

  online() {
    return !this.wifiDesligado;
  }

  private evento(tipo: string, texto: string) {
    this.eventos.unshift({ em: Date.now(), tipo, texto });
    if (this.eventos.length > 60) this.eventos.pop();
  }

  private async chave() {
    if (!this.chaveCache || this.chaveCache.codigo !== this.codigo) {
      this.chaveCache = { codigo: this.codigo, chave: await chaveDoCodigo(this.codigo) };
    }
    return this.chaveCache.chave;
  }

  // ---------- Física (1 passo = 1 s simulado) ----------
  passo() {
    const c = CENARIOS[this.cenario];
    const ruido = () => (Math.random() - 0.5) * 0.08;
    const modo = this.config.modo;
    if (modo === 'termostato') {
      // S1 mede a água do barrilhete; a saída liga a recirculação de água quente.
      this.s1 += this.bomba ? (62 - this.s1) * 0.02 : (c.amb + 10 - this.s1) * 0.006;
      this.s2 += (c.amb - this.s2) * 0.001;
    } else {
      const k = modo === 'piscina' ? 0.004 : 0.012;
      const perda = modo === 'piscina' ? 0.0012 : 0.0006;
      if (this.bomba) {
        const s1 = this.s1;
        this.s1 += (this.s2 - this.s1) * 0.1 + (c.alvo - this.s1) * 0.02;
        this.s2 += (s1 - this.s2) * k;
      } else {
        this.s1 += (c.alvo - this.s1) * 0.025;
      }
      this.s2 += (c.amb - this.s2) * perda;
    }
    this.s1 += ruido();
    this.s2 += ruido() * 0.3;
    this.rssi = Math.round(-58 + (Math.random() - 0.5) * 6);
    this.controlar();
  }

  // ---------- Lógica de controle (manual técnico) ----------
  controlar() {
    const agora = Date.now();
    const antes = this.bomba;
    const cfg = this.config;
    const tmax = cfg.tempMax[cfg.modo];

    if (this.manual && agora >= this.manual.ate) {
      this.manual = null;
      this.evento('manual', 'Controle manual encerrado. Voltou ao automático.');
    }

    let auto = false;
    let motivo: MotivoBomba;
    let protecao = false; // anticongelamento e alívio valem até no modo manual

    if (cfg.modo === 'termostato') {
      if (this.falhaS1) {
        motivo = 'falha_sensor';
      } else {
        if (this.s1 <= tmax - HIST_TERMOSTATO) this.aquecendo = true;
        if (this.s1 >= tmax) this.aquecendo = false;
        auto = this.aquecendo;
        motivo = this.aquecendo ? 'termostato_aquecendo' : 'termostato_ok';
      }
    } else if (this.falhaS1 || this.falhaS2) {
      motivo = 'falha_sensor';
      this.antigelo = this.alivio = this.difOn = false;
    } else {
      const antesAntigelo = this.antigelo;
      const antesAlivio = this.alivio;
      if (this.s1 <= 4) this.antigelo = true;
      if (this.s1 >= 9) this.antigelo = false;
      if (this.s2 >= tmax) this.noMax = true;
      if (this.s2 <= tmax - 1) this.noMax = false;
      const lim = LIMITE_ALIVIO[cfg.modo];
      if (this.noMax && this.s1 >= lim) this.alivio = true;
      if (!this.noMax || this.s1 <= lim - 1) this.alivio = false;
      const dif = this.s1 - this.s2;
      if (dif >= cfg.difLiga) this.difOn = true;
      else if (dif <= cfg.difDesliga) this.difOn = false;
      protecao = this.antigelo || this.alivio;
      auto = protecao || (!this.noMax && this.difOn);
      motivo = this.antigelo
        ? 'antigelo'
        : this.alivio
          ? 'alivio'
          : this.noMax
            ? 'temp_max'
            : this.difOn
              ? 'diferencial'
              : dif <= cfg.difDesliga
                ? 'diferencial_baixo'
                : 'aguardando';
      if (this.antigelo && !antesAntigelo) this.evento('alerta', 'Anticongelamento acionado (coletor a 4 °C ou menos).');
      if (this.alivio && !antesAlivio) this.evento('alerta', `Alívio de superaquecimento acionado (coletor a ${lim} °C).`);
    }

    if (motivo === 'falha_sensor') {
      this.bomba = false;
    } else if (this.manual) {
      this.bomba = this.manual.ligada || protecao;
      if (!protecao) motivo = 'manual';
    } else {
      this.bomba = auto;
    }
    this.motivo = motivo;
    if (this.bomba !== antes) this.evento('bomba', this.bomba ? `Bomba ligada (${TEXTO_MOTIVO[motivo]})` : `Bomba desligada (${TEXTO_MOTIVO[motivo]})`);
    if (this.pin && agora >= this.pin.ate) this.pin = null;
    if (this.trocaPendente && agora >= this.trocaPendente) this.trocaPendente = null;
  }

  alertas(): Alerta[] {
    const a: Alerta[] = [];
    if (this.falhaS1) a.push({ codigo: 'falha_s1', nivel: 'falha' });
    if (this.falhaS2 && this.config.modo !== 'termostato') a.push({ codigo: 'falha_s2', nivel: 'falha' });
    if (this.motivo === 'antigelo' || (this.antigelo && this.bomba)) a.push({ codigo: 'antigelo', nivel: 'atencao' });
    if (this.motivo === 'alivio' || (this.alivio && this.bomba)) a.push({ codigo: 'alivio', nivel: 'atencao' });
    if (this.manual) a.push({ codigo: 'manual_ativo', nivel: 'info' });
    return a;
  }

  status(): StatusResposta {
    const termo = this.config.modo === 'termostato';
    return {
      s1: this.falhaS1 ? null : arred(this.s1),
      s2: this.falhaS2 || termo ? null : arred(this.s2),
      bomba: this.bomba,
      motivo: this.motivo,
      modo: this.config.modo,
      tempMax: this.config.tempMax[this.config.modo],
      difLiga: this.config.difLiga,
      difDesliga: this.config.difDesliga,
      manual: this.manual,
      alertas: this.alertas(),
      rssi: this.rssi,
      agora: Date.now(),
    };
  }

  // ---------- Teclas e display do aparelho físico ----------
  entrarMenuInstalador() {
    const n = new Uint32Array(1);
    crypto.getRandomValues(n);
    this.pin = { valor: String(n[0] % 1000000).padStart(6, '0'), ate: Date.now() + PIN_MS };
    this.aoMudar();
  }
  sairMenu() {
    this.pin = null;
    if (this.trocaPendente) {
      this.trocaPendente = null;
      this.evento('seguranca', 'Troca de segredo cancelada no aparelho.');
    }
    this.aoMudar();
  }
  confirmarTroca() {
    if (!this.trocaPendente) return;
    this.trocaPendente = null;
    this.codigo = gerarCodigo();
    const n = Object.keys(this.tokens).length;
    this.tokens = {};
    this.intervencoes++;
    this.evento('seguranca', `Segredo trocado no aparelho. ${n} celular(es) desconectado(s). Nova etiqueta necessária.`);
    this.aoMudar();
  }
  resetFabrica() {
    const modo = this.config.modo;
    this.tokens = {};
    this.config = configFabrica(modo);
    this.manual = null;
    this.intervencoes = 0;
    this.eventos = [];
    this.falhas = 0;
    this.bloqueadoAte = 0;
    this.evento('sistema', 'Restaurado para os valores de fábrica.');
    this.controlar();
    this.aoMudar();
  }

  display(): [string, string] {
    const f = (x: number | null) => (x === null ? ' --' : x.toFixed(0).padStart(3));
    if (this.trocaPendente) return ['TROCAR SEGREDO?', 'SEL=SIM  ▼=NAO'];
    if (this.pin) {
      const s = Math.max(0, Math.ceil((this.pin.ate - Date.now()) / 1000));
      return ['PIN INSTALADOR', `${this.pin.valor}    ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`];
    }
    const st = this.status();
    if (this.falhaS1) return ['FALHA SENSOR S1', 'VERIFIQUE CABO'];
    if (this.falhaS2 && st.modo !== 'termostato') return ['FALHA SENSOR S2', 'VERIFIQUE CABO'];
    const l1 = st.modo === 'termostato' ? `S1${f(st.s1)}C  MAX${f(st.tempMax)}` : `S1${f(st.s1)}C S2${f(st.s2)}C`;
    const l2 = `${NOME_MODO[st.modo].toUpperCase().padEnd(10)}${st.bomba ? 'B:ON' : 'B:OFF'}`;
    return [l1, l2];
  }

  // ---------- API local ----------
  private async autenticar(token?: string) {
    if (!token) return null;
    return this.tokens[await sha256(token)] ?? null;
  }

  private async emitirToken(escopo: Escopo, celular: string) {
    const token = randomHex(32);
    this.tokens[await sha256(token)] = { escopo, celular: String(celular || 'Celular').slice(0, 40), desde: Date.now() };
    this.falhas = 0;
    this.evento('pareamento', `${celular || 'Celular'} pareado como ${escopo}.`);
    return token;
  }

  private falhou(): Resposta {
    this.falhas++;
    if (this.falhas >= MAX_FALHAS) {
      this.falhas = 0;
      this.bloqueadoAte = Date.now() + BLOQUEIO_MS;
      this.evento('seguranca', 'Pareamento bloqueado por 10 min após 5 tentativas erradas.');
      return erro(429, { erro: 'bloqueado', ate: this.bloqueadoAte });
    }
    return erro(401, { erro: 'credencial_invalida' });
  }

  async atender(metodo: Metodo, rota: string, body: unknown, token?: string): Promise<Resposta> {
    try {
      return await this.rotear(metodo, rota, (body ?? {}) as Record<string, unknown>, token);
    } finally {
      this.aoMudar();
    }
  }

  private async rotear(metodo: Metodo, rota: string, b: Record<string, unknown>, token?: string): Promise<Resposta> {
    const agora = Date.now();
    const chave = `${metodo} ${rota}`;

    if (chave === 'GET /api/info') {
      for (const [n, ate] of this.nonces) if (ate < agora) this.nonces.delete(n);
      const nonce = randomHex(16);
      this.nonces.set(nonce, agora + 60000);
      return r(200, { id: this.id, modelo: 'Prospector III 560', firmware: FIRMWARE, api: 1, nonce });
    }

    if (chave === 'POST /api/pair') {
      if (this.bloqueadoAte > agora) return erro(429, { erro: 'bloqueado', ate: this.bloqueadoAte });
      const nonce = String(b.nonce ?? '');
      const valido = (this.nonces.get(nonce) ?? 0) > agora;
      this.nonces.delete(nonce); // uso único
      if (!valido) return erro(401, { erro: 'credencial_invalida', detalhe: 'nonce' });
      const celular = String(b.celular ?? '');
      if (b.metodo === 'etiqueta') {
        const k = await this.chave();
        const cn = String(b.clientNonce ?? '');
        const esperado = await hmac(k, `pair|${this.id}|${nonce}|${cn}`);
        if (!iguais(String(b.prova ?? ''), esperado)) return this.falhou();
        const token = await this.emitirToken('cliente', celular);
        return r(200, { token, escopo: 'cliente', provaAparelho: await hmac(k, `device|${this.id}|${cn}|${nonce}`) });
      }
      if (b.metodo === 'pin') {
        if (!this.pin || this.pin.ate < agora || !iguais(String(b.pin ?? ''), this.pin.valor)) return this.falhou();
        this.pin = null; // uso único
        const token = await this.emitirToken('instalador', celular);
        return r(200, { token, escopo: 'instalador' });
      }
      return erro(400, { erro: 'pedido_invalido' });
    }

    const sessao = await this.autenticar(token);
    if (!sessao) return erro(401, { erro: 'nao_autorizado' });
    const instalador = sessao.escopo === 'instalador';

    switch (chave) {
      case 'GET /api/status':
        return r(200, this.status());

      case 'GET /api/config':
        return r(200, this.config);

      case 'PUT /api/config':
        return this.alterarConfig(b as ConfigPedido, sessao);

      case 'POST /api/bomba': {
        const acao = b.acao;
        if (acao === 'auto') {
          if (this.manual) this.evento('manual', `Automático retomado por ${sessao.celular}.`);
          this.manual = null;
        } else if (acao === 'ligar' || acao === 'desligar') {
          const min = Number(b.minutos ?? 30);
          if (![15, 30, 60].includes(min)) return erro(422, { erro: 'fora_da_faixa', detalhe: 'minutos' });
          this.manual = { ligada: acao === 'ligar', ate: agora + min * 60000 };
          this.evento('manual', `Bomba ${acao === 'ligar' ? 'ligada' : 'desligada'} manualmente por ${min} min (${sessao.celular}).`);
        } else return erro(400, { erro: 'pedido_invalido' });
        this.controlar();
        return r(200, this.status());
      }

      case 'GET /api/diagnostico': {
        if (!instalador) return erro(403, { erro: 'proibido' });
        const meu = await sha256(token!);
        return r(200, {
          firmware: FIRMWARE,
          intervencoes: this.intervencoes,
          sensores: { s1: this.falhaS1 ? 'aberto' : 'ok', s2: this.falhaS2 ? 'aberto' : 'ok' },
          rele: 'ok',
          rssi: this.rssi,
          celulares: Object.entries(this.tokens).map(([h, t]) => ({ celular: t.celular, escopo: t.escopo, desde: t.desde, esteCelular: h === meu })),
          eventos: this.eventos.slice(0, 30),
        });
      }

      case 'POST /api/unpair':
        delete this.tokens[await sha256(token!)];
        this.evento('pareamento', `${sessao.celular} despareado.`);
        return r(200, { ok: true });

      case 'POST /api/segredo/rotacionar':
        if (!instalador) return erro(403, { erro: 'proibido' });
        this.trocaPendente = agora + 2 * 60000;
        this.pin = null;
        this.evento('seguranca', 'Troca de segredo pedida pelo app. Aguardando confirmação no aparelho.');
        return r(202, { pendente: true });
    }
    return erro(404, { erro: 'nao_encontrado' });
  }

  private alterarConfig(p: ConfigPedido, sessao: TokenSalvo): Resposta {
    const novo: ConfigResposta = { ...this.config, tempMax: { ...this.config.tempMax } };
    const mudou: string[] = [];
    for (const campo of Object.keys(p) as (keyof ConfigPedido)[]) {
      if (!(campo in PERMISSOES)) return erro(400, { erro: 'pedido_invalido', detalhe: campo });
      if (!PERMISSOES[campo].includes(sessao.escopo)) return erro(403, { erro: 'proibido', detalhe: campo });
    }
    if (p.modo !== undefined) {
      if (!['piscina', 'boiler', 'termostato'].includes(p.modo)) return erro(422, { erro: 'fora_da_faixa', detalhe: 'modo' });
      if (p.modo !== novo.modo) mudou.push(`modo ${NOME_MODO[p.modo]}`);
      novo.modo = p.modo;
    }
    if (p.tempMax) {
      for (const m of Object.keys(p.tempMax) as Modo[]) {
        const v = Number(p.tempMax[m]);
        const f = FAIXAS.tempMax[m];
        if (!f || !Number.isInteger(v) || v < f.min || v > f.max) return erro(422, { erro: 'fora_da_faixa', detalhe: `tempMax.${m}` });
        if (v !== novo.tempMax[m]) mudou.push(`temp. máxima ${NOME_MODO[m].toLowerCase()} ${v} °C`);
        novo.tempMax[m] = v;
      }
    }
    for (const campo of ['difLiga', 'difDesliga'] as const) {
      if (p[campo] === undefined) continue;
      const v = Number(p[campo]);
      const f = FAIXAS[campo];
      if (!Number.isInteger(v) || v < f.min || v > f.max) return erro(422, { erro: 'fora_da_faixa', detalhe: campo });
      if (v !== novo[campo]) mudou.push(`${campo === 'difLiga' ? 'diferencial liga' : 'diferencial desliga'} ${v} °C`);
      novo[campo] = v;
    }
    if (novo.difDesliga >= novo.difLiga) return erro(422, { erro: 'fora_da_faixa', detalhe: 'desliga_menor_que_liga' });
    if (p.display !== undefined) {
      if (p.display !== 'sempre' && p.display !== 'temporizado') return erro(422, { erro: 'fora_da_faixa', detalhe: 'display' });
      if (p.display !== novo.display) mudou.push(`display ${p.display}`);
      novo.display = p.display;
    }
    this.config = novo;
    if (mudou.length) {
      this.intervencoes++;
      this.evento('config', `Ajuste (${sessao.escopo}): ${mudou.join(', ')}.`);
    }
    this.controlar();
    return r(200, this.config);
  }
}

export const TEXTO_MOTIVO: Record<MotivoBomba, string> = {
  diferencial: 'coletor mais quente que o reservatório',
  diferencial_baixo: 'diferença de temperatura pequena',
  aguardando: 'aguardando diferença de temperatura',
  temp_max: 'temperatura máxima atingida',
  antigelo: 'anticongelamento',
  alivio: 'alívio de superaquecimento',
  manual: 'controle manual',
  termostato_aquecendo: 'abaixo da temperatura programada',
  termostato_ok: 'temperatura programada atingida',
  falha_sensor: 'falha de sensor',
};
