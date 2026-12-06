import { AlertTriangle, ChevronLeft, CircleCheck, Info, Minus, Plus, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Alerta, CodigoAlerta } from '../api/contract';

export function Topo(props: { titulo: string; sub?: ReactNode; voltar?: () => void; acoes?: ReactNode }) {
  return (
    <header className="top">
      {props.voltar && (
        <button className="voltar" onClick={props.voltar} aria-label="Voltar">
          <ChevronLeft size={26} />
        </button>
      )}
      <div>
        <div className="titulo">{props.titulo}</div>
        {props.sub && <div className="sub">{props.sub}</div>}
      </div>
      {props.acoes && <div className="acoes">{props.acoes}</div>}
    </header>
  );
}

export function Aviso(props: { tipo: 'info' | 'warn' | 'err' | 'ok'; children: ReactNode }) {
  const Ic = props.tipo === 'err' ? XCircle : props.tipo === 'warn' ? AlertTriangle : props.tipo === 'ok' ? CircleCheck : Info;
  return (
    <div className={`banner ${props.tipo}`} role={props.tipo === 'err' ? 'alert' : 'status'}>
      <Ic size={18} aria-hidden="true" />
      <div>{props.children}</div>
    </div>
  );
}

export function Segmentado<T extends string | number>(props: {
  rotulo: string;
  valor: T;
  opcoes: { valor: T; texto: string }[];
  mudar: (v: T) => void;
  desativado?: boolean;
}) {
  return (
    <div className="seg" role="group" aria-label={props.rotulo}>
      {props.opcoes.map((o) => (
        <button
          key={String(o.valor)}
          type="button"
          aria-pressed={o.valor === props.valor}
          disabled={props.desativado}
          onClick={() => props.mudar(o.valor)}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

export function Passo(props: { rotulo: string; valor: number; min: number; max: number; mudar: (v: number) => void; unidade?: string }) {
  const u = props.unidade ?? ' °C';
  return (
    <div className="stepper">
      <button type="button" aria-label={`Diminuir ${props.rotulo}`} disabled={props.valor <= props.min} onClick={() => props.mudar(props.valor - 1)}>
        <Minus size={20} />
      </button>
      <div className="valor" aria-live="polite" aria-label={props.rotulo}>
        {props.valor}
        {u}
      </div>
      <button type="button" aria-label={`Aumentar ${props.rotulo}`} disabled={props.valor >= props.max} onClick={() => props.mudar(props.valor + 1)}>
        <Plus size={20} />
      </button>
    </div>
  );
}

export const TEXTO_ALERTA: Record<CodigoAlerta, { titulo: string; texto: string }> = {
  falha_s1: { titulo: 'Falha no sensor S1 (coletor)', texto: 'Sensor aberto ou em curto. A bomba fica desligada por segurança. Verifique o cabo e os bornes do sensor.' },
  falha_s2: { titulo: 'Falha no sensor S2 (reservatório)', texto: 'Sensor aberto ou em curto. A bomba fica desligada por segurança. Verifique o cabo e os bornes do sensor.' },
  antigelo: { titulo: 'Anticongelamento ativo', texto: 'O coletor chegou a 4 °C. A bomba liga até ele voltar a 9 °C, para proteger os coletores e a tubulação.' },
  alivio: { titulo: 'Alívio de superaquecimento', texto: 'O reservatório já está na temperatura máxima e o coletor esquentou demais. A bomba liga para aliviar os coletores.' },
  manual_ativo: { titulo: 'Controle manual ativo', texto: 'A bomba não está seguindo a regra de temperatura. Volta ao automático sozinha no fim do tempo.' },
};

export function tipoAlerta(a: Alerta): 'err' | 'warn' | 'info' {
  return a.nivel === 'falha' ? 'err' : a.nivel === 'atencao' ? 'warn' : 'info';
}

export function hora(ms: number) {
  return new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function haQuanto(ms: number) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return `há ${s} s`;
  return `há ${Math.round(s / 60)} min`;
}

export function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const grau = (x: number | null | undefined) => (x === null || x === undefined ? '--' : x.toFixed(1).replace('.', ','));
