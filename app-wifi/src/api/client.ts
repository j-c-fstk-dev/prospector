import type {
  BombaPedido,
  ConfigPedido,
  ConfigResposta,
  DiagnosticoResposta,
  Erro,
  InfoResposta,
  PairResposta,
  StatusResposta,
} from './contract';
import { chaveDoCodigo, hmac, iguais, randomHex } from './crypto';
import type { Metodo, Transport } from './transport';

export class ErroApi extends Error {
  constructor(public status: number, public dados: Erro) {
    super(dados.erro);
  }
}

// Cliente da API local. Um por aparelho pareado.
export class ClienteAparelho {
  constructor(private t: Transport, private token?: string) {}

  private async chamar<T>(metodo: Metodo, rota: string, body?: unknown): Promise<T> {
    const r = await this.t.request(metodo, rota, body, this.token);
    if (r.status >= 400) throw new ErroApi(r.status, (r.body as Erro) ?? { erro: 'pedido_invalido' });
    return r.body as T;
  }

  info() {
    return this.chamar<InfoResposta>('GET', '/api/info');
  }

  // Pareamento do cliente com o código da etiqueta (QR).
  // Prova mútua: o app prova que tem o código, e o aparelho prova que é o aparelho
  // daquela etiqueta. O código nunca é enviado.
  async parearEtiqueta(idEsperado: string, codigo: string, celular: string): Promise<PairResposta> {
    const info = await this.info();
    if (info.id !== idEsperado) throw new ErroApi(400, { erro: 'credencial_invalida', detalhe: 'aparelho_diferente' });
    const chave = await chaveDoCodigo(codigo);
    const clientNonce = randomHex(16);
    const prova = await hmac(chave, `pair|${info.id}|${info.nonce}|${clientNonce}`);
    const r = await this.chamar<PairResposta>('POST', '/api/pair', {
      metodo: 'etiqueta',
      nonce: info.nonce,
      clientNonce,
      prova,
      celular,
    });
    const esperado = await hmac(chave, `device|${info.id}|${clientNonce}|${info.nonce}`);
    if (!r.provaAparelho || !iguais(r.provaAparelho, esperado)) {
      throw new ErroApi(400, { erro: 'credencial_invalida', detalhe: 'aparelho_nao_autenticado' });
    }
    return r;
  }

  // Pareamento do instalador com o PIN mostrado no display.
  async parearPin(pin: string, celular: string): Promise<PairResposta> {
    const info = await this.info();
    return this.chamar<PairResposta>('POST', '/api/pair', { metodo: 'pin', nonce: info.nonce, pin, celular });
  }

  status() {
    return this.chamar<StatusResposta>('GET', '/api/status');
  }
  config() {
    return this.chamar<ConfigResposta>('GET', '/api/config');
  }
  salvarConfig(c: ConfigPedido) {
    return this.chamar<ConfigResposta>('PUT', '/api/config', c);
  }
  bomba(p: BombaPedido) {
    return this.chamar<StatusResposta>('POST', '/api/bomba', p);
  }
  diagnostico() {
    return this.chamar<DiagnosticoResposta>('GET', '/api/diagnostico');
  }
  desparear() {
    return this.chamar<{ ok: true }>('POST', '/api/unpair');
  }
  trocarSegredo() {
    return this.chamar<{ pendente: true }>('POST', '/api/segredo/rotacionar');
  }
}

export function mensagemErro(e: unknown): string {
  if (e instanceof ErroApi) {
    switch (e.dados.erro) {
      case 'credencial_invalida':
        if (e.dados.detalhe === 'aparelho_diferente') return 'Este código é de outro aparelho.';
        if (e.dados.detalhe === 'aparelho_nao_autenticado') return 'O aparelho não confirmou a etiqueta. Pareamento cancelado.';
        return 'Código ou PIN incorreto, ou já expirou.';
      case 'bloqueado': {
        const min = e.dados.ate ? Math.max(1, Math.ceil((e.dados.ate - Date.now()) / 60000)) : 10;
        return `Muitas tentativas erradas. Tente de novo em ${min} min.`;
      }
      case 'nao_autorizado':
        return 'Este celular não está mais pareado com o aparelho.';
      case 'proibido':
        return 'Somente o instalador pode alterar este ajuste.';
      case 'fora_da_faixa':
        return 'Valor fora da faixa permitida.';
      default:
        return 'O aparelho recusou o pedido.';
    }
  }
  if (e instanceof Error && e.message) return e.message;
  return 'Erro inesperado.';
}
