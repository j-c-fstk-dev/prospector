import { ChevronRight, Plus, WifiOff, Wrench } from 'lucide-react';
import { NOME_MODO } from '../api/contract';
import { Topo, grau } from '../components/ui';
import type { Nav } from '../nav';
import { usePareados, useStatus, type Pareado } from '../store';

function CartaoAparelho({ p, nav }: { p: Pareado; nav: Nav }) {
  const { status: s, offline, revogado } = useStatus(p, 3000);
  const termo = s?.modo === 'termostato';
  return (
    <button className="card clicavel aparelho-card" onClick={() => nav.ir({ t: 'aparelho', id: p.id, aba: 'painel' })}>
      <div className="linha">
        <div className="nome">{p.nome}</div>
        {revogado ? (
          <span className="pill err">Desconectado</span>
        ) : offline ? (
          <span className="pill warn">
            <WifiOff size={13} /> Sem resposta
          </span>
        ) : s ? (
          <span className={`pill ${s.bomba ? 'ok' : 'off'}`}>Bomba {s.bomba ? 'ligada' : 'desligada'}</span>
        ) : (
          <span className="pill off">Conectando…</span>
        )}
      </div>
      <div className="linha">
        <div className="temps-mini">
          {s
            ? termo
              ? `Água ${grau(s.s1)} °C · programado ${s.tempMax} °C`
              : `Coletor ${grau(s.s1)} °C · ${NOME_MODO[s.modo]} ${grau(s.s2)} °C`
            : p.id}
        </div>
        <ChevronRight size={18} aria-hidden="true" color="var(--mute)" />
      </div>
      {(p.escopo === 'instalador' || (s && s.alertas.some((a) => a.nivel !== 'info'))) && (
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          {p.escopo === 'instalador' && (
            <span className="pill navy">
              <Wrench size={12} /> Instalador
            </span>
          )}
          {s?.alertas
            .filter((a) => a.nivel !== 'info')
            .map((a) => (
              <span key={a.codigo} className={`pill ${a.nivel === 'falha' ? 'err' : 'warn'}`}>
                {a.codigo === 'antigelo' ? 'Anticongelamento' : a.codigo === 'alivio' ? 'Alívio' : 'Falha de sensor'}
              </span>
            ))}
        </div>
      )}
    </button>
  );
}

export function Lista({ nav }: { nav: Nav }) {
  const lista = usePareados();
  return (
    <div className="app">
      <Topo
        titulo="Meus aparelhos"
        sub={`${lista.length} pareado${lista.length === 1 ? '' : 's'} neste celular`}
        acoes={
          <button className="icone" aria-label="Adicionar aparelho" onClick={() => nav.ir({ t: 'inicio' })}>
            <Plus size={22} />
          </button>
        }
      />
      <main className="conteudo">
        {lista.map((p) => (
          <CartaoAparelho key={p.id} p={p} nav={nav} />
        ))}
        <button className="btn secundario" onClick={() => nav.ir({ t: 'escanear' })}>
          <Plus size={18} /> Adicionar aparelho
        </button>
        <button className="btn link" onClick={() => nav.ir({ t: 'inst_buscar' })}>
          <Wrench size={18} /> Acesso do instalador
        </button>
      </main>
    </div>
  );
}
