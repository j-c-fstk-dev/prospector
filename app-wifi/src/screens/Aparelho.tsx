import {
  Bell,
  Copy,
  Cpu,
  Fan,
  Gauge,
  Hand,
  KeyRound,
  Lock,
  RefreshCw,
  Settings,
  ShieldAlert,
  Snowflake,
  Sun,
  Thermometer,
  Unlink,
  Wrench,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { mensagemErro } from '../api/client';
import {
  FAIXAS,
  NOME_MODO,
  type ConfigPedido,
  type ConfigResposta,
  type DiagnosticoResposta,
  type Modo,
  type StatusResposta,
} from '../api/contract';
import { Aviso, Passo, Segmentado, TEXTO_ALERTA, Topo, grau, haQuanto, hora, mmss, tipoAlerta } from '../components/ui';
import type { Aba, Nav } from '../nav';
import { cliente, loja, usePareados, useStatus, type Pareado } from '../store';

const reservatorio = (m: Modo) => (m === 'piscina' ? 'a piscina' : 'o boiler');
const Reservatorio = (m: Modo) => (m === 'piscina' ? 'Piscina' : 'Boiler');

function explicar(s: StatusResposta): string {
  const dif = s.s1 !== null && s.s2 !== null ? s.s1 - s.s2 : null;
  const d = dif === null ? '' : `${grau(Math.abs(dif))} °C`;
  switch (s.motivo) {
    case 'diferencial':
      return `Ligada porque o coletor está ${d} mais quente que ${reservatorio(s.modo)}. Liga com ${s.difLiga} °C de diferença e desliga com ${s.difDesliga} °C.`;
    case 'diferencial_baixo':
      return `Desligada: o coletor não está quente o bastante. A bomba liga quando ele ficar ${s.difLiga} °C acima de ${reservatorio(s.modo)}.`;
    case 'aguardando':
      return s.bomba
        ? `Ligada. Continua até a diferença cair para ${s.difDesliga} °C.`
        : `Desligada. Liga quando o coletor ficar ${s.difLiga} °C acima de ${reservatorio(s.modo)}.`;
    case 'temp_max':
      return `Desligada: ${reservatorio(s.modo)} chegou na temperatura máxima de ${s.tempMax} °C.`;
    case 'antigelo':
      return 'Ligada pelo anticongelamento: o coletor chegou a 4 °C. Desliga quando ele voltar a 9 °C.';
    case 'alivio':
      return `Ligada pelo alívio: ${reservatorio(s.modo)} está no máximo e o coletor superaqueceu.`;
    case 'manual':
      return s.manual ? `Controle manual: ${s.manual.ligada ? 'ligada' : 'desligada'} até ${hora(s.manual.ate)}.` : 'Controle manual.';
    case 'termostato_aquecendo':
      return `Ligada: a água está abaixo de ${s.tempMax - 4} °C. Desliga ao chegar em ${s.tempMax} °C.`;
    case 'termostato_ok':
      return `Desligada: a água está na temperatura programada (${s.tempMax} °C).`;
    case 'falha_sensor':
      return 'Desligada por segurança: um sensor está com falha.';
  }
}

// ---------- Tela com abas ----------
export function AparelhoTela({ nav, id, aba }: { nav: Nav; id: string; aba: Aba }) {
  const lista = usePareados();
  const p = lista.find((x) => x.id === id);
  const st = useStatus(p);
  if (!p) {
    return (
      <div className="app">
        <Topo titulo="Aparelho" voltar={() => nav.raiz()} />
        <main className="conteudo">
          <Aviso tipo="info">Este aparelho não está mais pareado neste celular.</Aviso>
        </main>
      </div>
    );
  }
  const s = st.status;
  const nAlertas = s?.alertas.filter((a) => a.nivel !== 'info').length ?? 0;
  const mudar = (a: Aba) => nav.substituir({ t: 'aparelho', id, aba: a });

  return (
    <div className="app">
      <Topo
        titulo={p.nome}
        voltar={() => nav.raiz()}
        sub={
          <>
            <span className="dot" style={{ background: st.revogado ? '#f87171' : st.offline ? '#fbbf24' : s ? '#4ade80' : '#94a3b8' }} />
            {st.revogado ? 'Desconectado' : st.offline ? 'Sem resposta' : s ? `Online · ${NOME_MODO[s.modo]}` : 'Conectando…'}
            {p.escopo === 'instalador' && ' · Instalador'}
          </>
        }
      />
      <main className="conteudo">
        {st.revogado && (
          <Aviso tipo="err">
            Este celular foi desconectado do aparelho. Isso acontece quando o segredo é trocado ou o acesso é removido.
            <div style={{ display: 'flex', gap: 16 }}>
              <button className="acao" onClick={() => nav.ir({ t: 'escanear' })}>
                Parear de novo
              </button>
              <button
                className="acao"
                onClick={() => {
                  loja.remover(p.id);
                  nav.raiz();
                }}
              >
                Remover da lista
              </button>
            </div>
          </Aviso>
        )}
        {st.offline && !st.revogado && (
          <Aviso tipo="warn">
            Sem resposta do aparelho{st.ultima ? ` ${haQuanto(st.ultima)}` : ''}. {s ? 'Mostrando a última leitura.' : ''} Confira se ele está ligado e se o celular está na mesma rede Wi-Fi.
          </Aviso>
        )}
        {aba === 'painel' && <Painel p={p} s={s} velho={st.offline} nav={nav} irAlertas={() => mudar('alertas')} />}
        {aba === 'alertas' && <Alertas p={p} s={s} nav={nav} />}
        {aba === 'ajustes' && <Ajustes p={p} nav={nav} atualizar={st.atualizar} />}
      </main>
      <nav className="tabs" aria-label="Seções do aparelho">
        <BotaoAba ativo={aba === 'painel'} onClick={() => mudar('painel')} icone={<Gauge size={22} />} texto="Painel" />
        <BotaoAba ativo={aba === 'alertas'} onClick={() => mudar('alertas')} icone={<Bell size={22} />} texto="Alertas" badge={nAlertas} />
        <BotaoAba ativo={aba === 'ajustes'} onClick={() => mudar('ajustes')} icone={<Settings size={22} />} texto="Ajustes" />
      </nav>
    </div>
  );
}

function BotaoAba(props: { ativo: boolean; onClick: () => void; icone: ReactNode; texto: string; badge?: number }) {
  return (
    <button aria-current={props.ativo ? 'page' : undefined} onClick={props.onClick}>
      {props.icone}
      {props.texto}
      {!!props.badge && <span className="badge">{props.badge}</span>}
    </button>
  );
}

// ---------- Painel ----------
function Painel({ p, s, velho, nav, irAlertas }: { p: Pareado; s: StatusResposta | null; velho: boolean; nav: Nav; irAlertas: () => void }) {
  if (!s) return <div className="muted">Lendo o aparelho…</div>;
  const termo = s.modo === 'termostato';
  const dif = s.s1 !== null && s.s2 !== null ? s.s1 - s.s2 : null;
  const graves = s.alertas.filter((a) => a.nivel !== 'info');

  // Régua da diferença coletor - reservatório
  const fim = Math.max(s.difLiga + 6, (dif ?? 0) + 2, 12);
  const ini = Math.min(-4, (dif ?? 0) - 1);
  const pct = (x: number) => `${(((x - ini) / (fim - ini)) * 100).toFixed(1)}%`;

  return (
    <>
      {graves.map((a) => (
        <Aviso key={a.codigo} tipo={tipoAlerta(a)}>
          <b>{TEXTO_ALERTA[a.codigo].titulo}.</b>{' '}
          <button className="acao" onClick={irAlertas}>
            Ver detalhes
          </button>
        </Aviso>
      ))}
      <div className="temps">
        <div className={`temp coletor ${velho ? 'velho' : ''}`}>
          <div className="rotulo">
            {termo ? <Thermometer size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
            {termo ? 'Água (S1)' : 'Coletor (S1)'}
          </div>
          <div className="num">
            {grau(s.s1)}
            <small>°C</small>
          </div>
        </div>
        <div className={`temp ${velho ? 'velho' : ''}`}>
          <div className="rotulo">
            <Thermometer size={15} aria-hidden="true" />
            {termo ? 'Programado' : `${Reservatorio(s.modo)} (S2)`}
          </div>
          <div className="num">
            {termo ? s.tempMax : grau(s.s2)}
            <small>°C</small>
          </div>
        </div>
      </div>

      <div className="card">
        <div className={`bomba ${s.bomba ? 'on' : ''}`}>
          <div className="roda" aria-hidden="true">
            <Fan size={28} />
          </div>
          <div>
            <div className="estado">Bomba {s.bomba ? 'ligada' : 'desligada'}</div>
            <div className="muted">{explicar(s)}</div>
          </div>
        </div>
        {!termo && dif !== null && (
          <>
            <div
              className="regua"
              style={{ ['--d' as string]: pct(s.difDesliga), ['--l' as string]: pct(s.difLiga) }}
              role="img"
              aria-label={`Diferença atual ${grau(dif)} °C. Desliga em ${s.difDesliga} °C, liga em ${s.difLiga} °C.`}
            >
              <div className="trilho" />
              <div className="marca" style={{ left: pct(s.difDesliga) }} />
              <div className="marca" style={{ left: pct(s.difLiga) }} />
              <div className="agora" style={{ left: pct(Math.max(ini, Math.min(fim, dif))) }} />
            </div>
            <div className="regua-legenda">
              <span>
                Diferença agora: <b style={{ color: 'var(--ink)' }}>{dif >= 0 ? '+' : ''}{grau(dif)} °C</b>
              </span>
              <span>
                desliga {s.difDesliga} · liga {s.difLiga}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="card linhas">
        <div>
          <span className="k">Temperatura máxima</span>
          <span className="v">{s.tempMax} °C</span>
        </div>
        {!termo && (
          <div>
            <span className="k">Diferencial liga / desliga</span>
            <span className="v">
              {s.difLiga} °C / {s.difDesliga} °C
            </span>
          </div>
        )}
        <div>
          <span className="k">Sinal Wi-Fi</span>
          <span className="v">{s.rssi > -65 ? 'Bom' : s.rssi > -75 ? 'Regular' : 'Fraco'}</span>
        </div>
      </div>
      <div className="empurra" />
      <button className="btn secundario" onClick={() => nav.ir({ t: 'manual', id: p.id })}>
        <Hand size={20} /> {s.manual ? `Manual ativo até ${hora(s.manual.ate)}` : 'Controle manual da bomba'}
      </button>
    </>
  );
}

// ---------- Controle manual ----------
export function Manual({ nav, id }: { nav: Nav; id: string }) {
  const p = usePareados().find((x) => x.id === id);
  const st = useStatus(p, 1500);
  const [acao, setAcao] = useState<'ligar' | 'desligar'>('ligar');
  const [min, setMin] = useState<15 | 30 | 60>(30);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [, setRelogio] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setRelogio((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  if (!p) return null;
  const s = st.status;
  const enviar = async (pedido: Parameters<ReturnType<typeof cliente>['bomba']>[0]) => {
    setEnviando(true);
    setErro('');
    try {
      await cliente(p).bomba(pedido);
      st.atualizar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="app">
      <Topo titulo="Controle manual" sub={p.nome} voltar={nav.voltar} />
      <main className="conteudo">
        {st.offline && <Aviso tipo="warn">Sem resposta do aparelho. Os comandos não podem ser enviados agora.</Aviso>}
        {s && (
          <div className="card">
            <div className={`bomba ${s.bomba ? 'on' : ''}`}>
              <div className="roda" aria-hidden="true">
                <Fan size={28} />
              </div>
              <div>
                <div className="estado">Bomba {s.bomba ? 'ligada' : 'desligada'}</div>
                <div className="muted">{s.manual ? 'Em controle manual' : 'No automático'}</div>
              </div>
            </div>
          </div>
        )}
        {s?.manual ? (
          <>
            <div className="card" style={{ textAlign: 'center' }}>
              <div className="muted">Volta ao automático em</div>
              <div className="contagem" aria-live="off">
                {mmss(s.manual.ate - Date.now())}
              </div>
              <div className="muted pequeno">às {hora(s.manual.ate)}</div>
            </div>
            {s.motivo === 'antigelo' || s.motivo === 'alivio' ? (
              <Aviso tipo="warn">A proteção do aparelho ({s.motivo === 'antigelo' ? 'anticongelamento' : 'alívio'}) ligou a bomba, mesmo no manual.</Aviso>
            ) : null}
            <div className="empurra" />
            <button className="btn primario" disabled={enviando || st.offline} onClick={() => enviar({ acao: 'auto' })}>
              Voltar ao automático agora
            </button>
          </>
        ) : (
          <>
            <h2 className="secao">O que fazer com a bomba</h2>
            <Segmentado
              rotulo="Ação"
              valor={acao}
              mudar={setAcao}
              opcoes={[
                { valor: 'ligar', texto: 'Ligar' },
                { valor: 'desligar', texto: 'Desligar' },
              ]}
            />
            <h2 className="secao">Por quanto tempo</h2>
            <Segmentado
              rotulo="Duração"
              valor={min}
              mudar={setMin}
              opcoes={[
                { valor: 15, texto: '15 min' },
                { valor: 30, texto: '30 min' },
                { valor: 60, texto: '1 hora' },
              ]}
            />
            <Aviso tipo="info">
              Durante o manual a bomba não segue a regra de temperatura. O anticongelamento e o alívio de superaquecimento continuam protegendo os coletores. No fim do tempo o aparelho volta ao automático sozinho.
            </Aviso>
            <div className="empurra" />
            <button className="btn primario" disabled={enviando || st.offline || !s} onClick={() => enviar({ acao, minutos: min })}>
              <Hand size={20} /> {acao === 'ligar' ? 'Ligar' : 'Desligar'} por {min === 60 ? '1 hora' : `${min} min`}
            </button>
          </>
        )}
        {erro && <Aviso tipo="err">{erro}</Aviso>}
      </main>
    </div>
  );
}

// ---------- Alertas ----------
function Alertas({ p, s, nav }: { p: Pareado; s: StatusResposta | null; nav: Nav }) {
  return (
    <>
      <h2 className="secao">Agora</h2>
      {!s ? (
        <div className="muted">Lendo o aparelho…</div>
      ) : s.alertas.length === 0 ? (
        <Aviso tipo="ok">Tudo certo. Nenhum alerta neste momento.</Aviso>
      ) : (
        s.alertas.map((a) => (
          <Aviso key={a.codigo} tipo={tipoAlerta(a)}>
            <b>{TEXTO_ALERTA[a.codigo].titulo}</b>
            <div>{TEXTO_ALERTA[a.codigo].texto}</div>
          </Aviso>
        ))
      )}
      <h2 className="secao">O que o aparelho faz sozinho</h2>
      <div className="card linhas">
        <div>
          <span className="k" style={{ display: 'flex', gap: 8 }}>
            <Snowflake size={18} aria-hidden="true" /> Anticongelamento
          </span>
          <span className="v">liga em 4 °C</span>
        </div>
        <div>
          <span className="k" style={{ display: 'flex', gap: 8 }}>
            <Sun size={18} aria-hidden="true" /> Alívio de superaquecimento
          </span>
          <span className="v">{s?.modo === 'boiler' ? '80 °C' : '60 °C'}</span>
        </div>
        <div>
          <span className="k" style={{ display: 'flex', gap: 8 }}>
            <ShieldAlert size={18} aria-hidden="true" /> Falha de sensor
          </span>
          <span className="v">bomba desliga</span>
        </div>
      </div>
      {p.escopo === 'instalador' ? (
        <button className="btn secundario" onClick={() => nav.ir({ t: 'diagnostico', id: p.id })}>
          <Cpu size={18} /> Histórico completo no diagnóstico
        </button>
      ) : (
        <p className="muted pequeno" style={{ margin: 0 }}>
          O histórico completo de eventos fica disponível para o instalador.
        </p>
      )}
    </>
  );
}

// ---------- Ajustes ----------
function Ajustes({ p, nav, atualizar }: { p: Pareado; nav: Nav; atualizar: () => void }) {
  const inst = p.escopo === 'instalador';
  const [cfg, setCfg] = useState<ConfigResposta | null>(null);
  const [rascunho, setRascunho] = useState<ConfigResposta | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'err' | 'info'; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [nome, setNome] = useState(p.nome);
  const [confirmar, setConfirmar] = useState<'' | 'desparear' | 'segredo'>('');

  const carregar = async () => {
    try {
      const c = await cliente(p).config();
      setCfg(c);
      setRascunho(c);
    } catch (e) {
      setMsg({ tipo: 'err', texto: mensagemErro(e) });
    }
  };
  useEffect(() => {
    carregar();
  }, [p.id, p.token]);

  const mudou = cfg && rascunho && JSON.stringify(cfg) !== JSON.stringify(rascunho);
  const invalido = rascunho && rascunho.difDesliga >= rascunho.difLiga;

  const salvar = async () => {
    if (!cfg || !rascunho) return;
    const pedido: ConfigPedido = {};
    if (rascunho.modo !== cfg.modo) pedido.modo = rascunho.modo;
    if (rascunho.tempMax[rascunho.modo] !== cfg.tempMax[rascunho.modo]) pedido.tempMax = { [rascunho.modo]: rascunho.tempMax[rascunho.modo] };
    if (inst) {
      if (rascunho.difLiga !== cfg.difLiga) pedido.difLiga = rascunho.difLiga;
      if (rascunho.difDesliga !== cfg.difDesliga) pedido.difDesliga = rascunho.difDesliga;
      if (rascunho.display !== cfg.display) pedido.display = rascunho.display;
    }
    setSalvando(true);
    setMsg(null);
    try {
      const novo = await cliente(p).salvarConfig(pedido);
      setCfg(novo);
      setRascunho(novo);
      setMsg({ tipo: 'ok', texto: 'Ajustes salvos no aparelho.' });
      atualizar();
    } catch (e) {
      setMsg({ tipo: 'err', texto: mensagemErro(e) });
    } finally {
      setSalvando(false);
    }
  };

  const desparear = async () => {
    try {
      await cliente(p).desparear();
    } catch {
      /* sem conexão: remove só deste celular */
    }
    loja.remover(p.id);
    nav.raiz();
  };

  const trocarSegredo = async () => {
    setConfirmar('');
    try {
      await cliente(p).trocarSegredo();
      setMsg({ tipo: 'info', texto: 'Confirme no aparelho: o display mostra TROCAR SEGREDO?. Pressione SEL para confirmar. Todos os celulares serão desconectados e a etiqueta antiga deixa de valer.' });
    } catch (e) {
      setMsg({ tipo: 'err', texto: mensagemErro(e) });
    }
  };

  const r = rascunho;
  const faixa = r ? FAIXAS.tempMax[r.modo] : null;

  return (
    <>
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      {!r || !faixa ? (
        <div className="muted">Lendo ajustes…</div>
      ) : (
        <>
          <h2 className="secao">Modo de operação</h2>
          <Segmentado
            rotulo="Modo de operação"
            valor={r.modo}
            mudar={(m) => setRascunho({ ...r, modo: m })}
            opcoes={(['piscina', 'boiler', 'termostato'] as Modo[]).map((m) => ({ valor: m, texto: NOME_MODO[m] }))}
          />
          {r.modo === 'termostato' && r.modo !== cfg?.modo && (
            <p className="muted pequeno" style={{ margin: 0 }}>
              No termostato o aparelho usa só o sensor S1.
            </p>
          )}
          <h2 className="secao">Temperatura máxima ({NOME_MODO[r.modo].toLowerCase()})</h2>
          <div className="card">
            <Passo
              rotulo="Temperatura máxima"
              valor={r.tempMax[r.modo]}
              min={faixa.min}
              max={faixa.max}
              mudar={(v) => setRascunho({ ...r, tempMax: { ...r.tempMax, [r.modo]: v } })}
            />
            <div className="muted pequeno" style={{ textAlign: 'center', marginTop: 6 }}>
              Faixa: {faixa.min} °C a {faixa.max} °C · fábrica {faixa.padrao} °C
            </div>
          </div>

          {r.modo !== 'termostato' && (
            <>
              <h2 className="secao">Diferenciais da bomba</h2>
              {inst ? (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <div className="muted pequeno">Liga quando o coletor estiver mais quente em</div>
                    <Passo rotulo="Diferencial liga" valor={r.difLiga} min={FAIXAS.difLiga.min} max={FAIXAS.difLiga.max} mudar={(v) => setRascunho({ ...r, difLiga: v })} />
                  </div>
                  <div>
                    <div className="muted pequeno">Desliga quando a diferença cair para</div>
                    <Passo
                      rotulo="Diferencial desliga"
                      valor={r.difDesliga}
                      min={FAIXAS.difDesliga.min}
                      max={FAIXAS.difDesliga.max}
                      mudar={(v) => setRascunho({ ...r, difDesliga: v })}
                    />
                  </div>
                  {invalido && <div className="erro-campo">O diferencial desliga precisa ser menor que o liga.</div>}
                </div>
              ) : (
                <div className="card linhas">
                  <div>
                    <span className="k" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <Lock size={15} aria-hidden="true" /> Liga / desliga
                    </span>
                    <span className="v">
                      {r.difLiga} °C / {r.difDesliga} °C
                    </span>
                  </div>
                  <div className="muted pequeno" style={{ display: 'block' }}>
                    Ajustado pelo instalador, de acordo com a sua instalação.
                  </div>
                </div>
              )}
            </>
          )}

          {inst && (
            <>
              <h2 className="secao">Display do aparelho</h2>
              <Segmentado
                rotulo="Display"
                valor={r.display}
                mudar={(v) => setRascunho({ ...r, display: v })}
                opcoes={[
                  { valor: 'temporizado', texto: 'Temporizado' },
                  { valor: 'sempre', texto: 'Sempre ligado' },
                ]}
              />
            </>
          )}

          {mudou && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn secundario" onClick={() => setRascunho(cfg)} disabled={salvando}>
                Desfazer
              </button>
              <button className="btn primario" onClick={salvar} disabled={salvando || !!invalido}>
                {salvando ? 'Salvando…' : 'Salvar no aparelho'}
              </button>
            </div>
          )}
        </>
      )}

      <h2 className="secao">Este celular</h2>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="campo">
          <label htmlFor="f-renome">Nome do aparelho</label>
          <input id="f-renome" value={nome} maxLength={30} onChange={(e) => setNome(e.target.value)} onBlur={() => nome.trim() && loja.renomear(p.id, nome.trim())} />
        </div>
        <div className="linha">
          <span className="muted">Acesso</span>
          <span className={`pill ${inst ? 'navy' : 'off'}`}>{inst ? 'Instalador' : 'Cliente'}</span>
        </div>
        <div className="linha">
          <span className="muted">ID</span>
          <span style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontWeight: 600 }}>{p.id}</span>
        </div>
      </div>

      {inst ? (
        <>
          <button className="btn secundario" onClick={() => nav.ir({ t: 'diagnostico', id: p.id })}>
            <Cpu size={18} /> Diagnóstico
          </button>
          {confirmar === 'segredo' ? (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <b>Trocar o segredo do aparelho?</b>
              <span className="muted">Todos os celulares serão desconectados e será preciso uma etiqueta nova. Use quando a etiqueta foi exposta ou o imóvel mudou de dono.</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn secundario" onClick={() => setConfirmar('')}>
                  Cancelar
                </button>
                <button className="btn perigo" onClick={trocarSegredo}>
                  Trocar
                </button>
              </div>
            </div>
          ) : (
            <button className="btn perigo" onClick={() => setConfirmar('segredo')}>
              <KeyRound size={18} /> Trocar segredo do aparelho
            </button>
          )}
        </>
      ) : (
        <button className="btn secundario" onClick={() => nav.ir({ t: 'inst_pin', id: p.id, origem: p.origem })}>
          <Wrench size={18} /> Entrar como instalador
        </button>
      )}
      {confirmar === 'desparear' ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <b>Desparear este aparelho?</b>
          <span className="muted">Este celular perde o acesso. Para voltar, será preciso a etiqueta ou o PIN do instalador.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn secundario" onClick={() => setConfirmar('')}>
              Cancelar
            </button>
            <button className="btn perigo" onClick={desparear}>
              Desparear
            </button>
          </div>
        </div>
      ) : (
        <button className="btn perigo" onClick={() => setConfirmar('desparear')}>
          <Unlink size={18} /> Desparear este aparelho
        </button>
      )}
    </>
  );
}

// ---------- Diagnóstico (instalador) ----------
export function Diagnostico({ nav, id }: { nav: Nav; id: string }) {
  const p = usePareados().find((x) => x.id === id);
  const [d, setD] = useState<DiagnosticoResposta | null>(null);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState('');

  const carregar = async () => {
    if (!p) return;
    setErro('');
    try {
      setD(await cliente(p).diagnostico());
    } catch (e) {
      setErro(mensagemErro(e));
    }
  };
  useEffect(() => {
    carregar();
  }, [id]);

  if (!p) return null;
  const relatorio = () =>
    d
      ? [
          `Prospector III 560 · ${p.id}`,
          `Firmware ${d.firmware} · intervenções ${d.intervencoes}`,
          `Sensor S1: ${d.sensores.s1} · Sensor S2: ${d.sensores.s2} · relé ${d.rele} · Wi-Fi ${d.rssi} dBm`,
          '',
          'Eventos:',
          ...d.eventos.map((e) => `${new Date(e.em).toLocaleString('pt-BR')}  ${e.texto}`),
        ].join('\n')
      : '';
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(relatorio());
      setCopiado('Relatório copiado.');
    } catch {
      setCopiado('Não foi possível copiar neste navegador.');
    }
  };

  const ok = (x: string) => <span className={`pill ${x === 'ok' ? 'ok' : 'err'}`}>{x === 'ok' ? 'OK' : 'Aberto / curto'}</span>;

  return (
    <div className="app">
      <Topo
        titulo="Diagnóstico"
        sub={p.nome}
        voltar={nav.voltar}
        acoes={
          <button className="icone" aria-label="Atualizar" onClick={carregar}>
            <RefreshCw size={20} />
          </button>
        }
      />
      <main className="conteudo">
        {erro && <Aviso tipo="err">{erro}</Aviso>}
        {d && (
          <>
            <div className="card linhas">
              <div>
                <span className="k">Sensor S1 (coletor)</span>
                {ok(d.sensores.s1)}
              </div>
              <div>
                <span className="k">Sensor S2 (reservatório)</span>
                {ok(d.sensores.s2)}
              </div>
              <div>
                <span className="k">Saída da bomba</span>
                <span className="pill ok">Relé OK</span>
              </div>
              <div>
                <span className="k">Sinal Wi-Fi</span>
                <span className="v">{d.rssi} dBm</span>
              </div>
              <div>
                <span className="k">Firmware</span>
                <span className="v">{d.firmware}</span>
              </div>
              <div>
                <span className="k">Intervenções</span>
                <span className="v">{d.intervencoes}</span>
              </div>
            </div>
            <h2 className="secao">Celulares com acesso</h2>
            <div className="card linhas">
              {d.celulares.map((c, i) => (
                <div key={i}>
                  <span className="k">
                    {c.celular}
                    {c.esteCelular ? ' (este)' : ''}
                  </span>
                  <span className={`pill ${c.escopo === 'instalador' ? 'navy' : 'off'}`}>{c.escopo}</span>
                </div>
              ))}
            </div>
            <h2 className="secao">Eventos recentes</h2>
            <div className="card">
              {d.eventos.length === 0 ? (
                <div className="muted">Nenhum evento ainda.</div>
              ) : (
                <ul className="eventos">
                  {d.eventos.map((e, i) => (
                    <li key={i}>
                      <time dateTime={new Date(e.em).toISOString()}>{hora(e.em)}</time>
                      <span>{e.texto}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button className="btn secundario" onClick={copiar}>
              <Copy size={18} /> Copiar relatório para o suporte
            </button>
            {copiado && <div className="muted pequeno">{copiado}</div>}
          </>
        )}
      </main>
    </div>
  );
}
