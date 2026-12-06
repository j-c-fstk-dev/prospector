import { Camera, Check, Image as ImageIcon, KeyRound, Keyboard, Loader2, Network, QrCode, Router, Wrench, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ClienteAparelho, mensagemErro } from '../api/client';
import { NOME_MODO } from '../api/contract';
import { lerQr, normalizarCodigo } from '../api/crypto';
import { Aviso, Topo } from '../components/ui';
import type { Nav } from '../nav';
import { simulador } from '../sim/registry';
import { canal, loja, nomeDoCelular, transporte, type Origem } from '../store';

const SIM: Origem = { tipo: 'sim' };

function Ilustracao() {
  return (
    <svg width="220" height="150" viewBox="0 0 220 150" role="img" aria-label="Aparelho Prospector conectado ao celular por Wi-Fi">
      <circle cx="186" cy="28" r="16" fill="#F29F05" />
      <g stroke="#F29F05" strokeWidth="3" strokeLinecap="round">
        <path d="M186 2v6M186 48v6M160 28h6M206 28h6M168 10l4 4M200 42l4 4M204 10l-4 4" />
      </g>
      <rect x="14" y="54" width="104" height="82" rx="10" fill="#E6EBF1" stroke="#0A2540" strokeWidth="2.5" />
      <rect x="26" y="68" width="80" height="30" rx="4" fill="#B5CF6B" stroke="#4B5D26" strokeWidth="2" />
      <path d="M33 79h30M33 88h44" stroke="#1B2A0E" strokeWidth="3" strokeLinecap="round" />
      <circle cx="40" cy="116" r="7" fill="#fff" stroke="#0A2540" strokeWidth="2" />
      <circle cx="66" cy="116" r="7" fill="#fff" stroke="#0A2540" strokeWidth="2" />
      <circle cx="92" cy="116" r="7" fill="#fff" stroke="#0A2540" strokeWidth="2" />
      <g fill="none" stroke="#1E3A5F" strokeWidth="3" strokeLinecap="round">
        <path d="M128 80q12-12 24 0" />
        <path d="M122 72q18-18 36 0" opacity=".6" />
        <path d="M116 64q24-24 48 0" opacity=".35" />
      </g>
      <rect x="160" y="64" width="46" height="80" rx="9" fill="#0A2540" />
      <rect x="165" y="72" width="36" height="62" rx="4" fill="#F5F7FA" />
      <rect x="169" y="78" width="13" height="13" rx="3" fill="#FFF4DC" />
      <rect x="185" y="78" width="13" height="13" rx="3" fill="#DCFCE7" />
      <rect x="169" y="96" width="29" height="8" rx="3" fill="#0A2540" />
    </svg>
  );
}

export function Inicio({ nav }: { nav: Nav }) {
  return (
    <div className="app">
      <Topo titulo="Prospector III 560" sub="Santhiago Tecnologias" />
      <main className="conteudo">
        <div className="hero-ilustracao">
          <Ilustracao />
        </div>
        <div>
          <h1 style={{ fontSize: 24, margin: '4px 0 6px', color: 'var(--navy)' }}>Seu aquecimento solar no celular</h1>
          <p className="muted" style={{ margin: 0, fontSize: 14.5 }}>
            Pareie o aparelho para ver as temperaturas, saber por que a bomba ligou e controlar a bomba quando precisar. Sem cadastro: o acesso fica guardado só neste celular.
          </p>
        </div>
        <div className="empurra" />
        <button className="btn primario" onClick={() => nav.ir({ t: 'escanear' })}>
          <QrCode size={20} /> Escanear QR da etiqueta
        </button>
        <button className="btn secundario" onClick={() => nav.ir({ t: 'codigo' })}>
          <Keyboard size={20} /> Digitar código da etiqueta
        </button>
        <button className="btn link" onClick={() => nav.ir({ t: 'inst_buscar' })}>
          <Wrench size={18} /> Sou instalador
        </button>
      </main>
    </div>
  );
}

// ---------- Leitura do QR ----------
type Detector = { detect: (src: CanvasImageSource | ImageBitmap) => Promise<{ rawValue: string }[]> };
function criarDetector(): Detector | null {
  const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
  return BD ? new BD({ formats: ['qr_code'] }) : null;
}

export function Escanear({ nav }: { nav: Nav }) {
  const video = useRef<HTMLVideoElement>(null);
  const [estado, setEstado] = useState<'parada' | 'ativa' | 'sem_suporte' | 'negada'>('parada');
  const [erro, setErro] = useState('');
  const stream = useRef<MediaStream | null>(null);

  const usarTexto = (texto: string) => {
    const q = lerQr(texto);
    if (!q) {
      setErro('Este QR não é de um Prospector III 560.');
      return false;
    }
    nav.substituir({ t: 'conectar', id: q.id, codigo: q.codigo, origem: SIM });
    return true;
  };

  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  const abrirCamera = async () => {
    setErro('');
    const det = criarDetector();
    if (!det || !navigator.mediaDevices?.getUserMedia) {
      setEstado('sem_suporte');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      stream.current = s;
      setEstado('ativa');
      const v = video.current!;
      v.srcObject = s;
      await v.play();
      const loop = async () => {
        if (!stream.current) return;
        try {
          const r = await det.detect(v);
          if (r[0] && usarTexto(r[0].rawValue)) {
            s.getTracks().forEach((t) => t.stop());
            stream.current = null;
            return;
          }
        } catch {
          /* quadro ainda não pronto */
        }
        setTimeout(loop, 300);
      };
      loop();
    } catch {
      setEstado('negada');
    }
  };

  const lerFoto = async (f: File | undefined) => {
    if (!f) return;
    const det = criarDetector();
    if (!det) {
      setEstado('sem_suporte');
      return;
    }
    try {
      const r = await det.detect(await createImageBitmap(f));
      if (!r[0]) setErro('Não encontrei um QR na foto. Tente aproximar a câmera da etiqueta.');
      else usarTexto(r[0].rawValue);
    } catch {
      setErro('Não foi possível ler a foto.');
    }
  };

  return (
    <div className="app">
      <Topo titulo="Escanear etiqueta" voltar={nav.voltar} />
      <main className="conteudo">
        <div className="camera">
          <video ref={video} playsInline muted hidden={estado !== 'ativa'} />
          {estado === 'ativa' && <div className="mira" aria-hidden="true" />}
          {estado !== 'ativa' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <QrCode size={48} aria-hidden="true" />
              {estado === 'parada' && <span>Aponte a câmera para o QR code na etiqueta lateral do aparelho.</span>}
              {estado === 'sem_suporte' && <span>Este navegador não lê QR pela câmera. Use o código impresso na etiqueta.</span>}
              {estado === 'negada' && <span>A câmera não foi liberada. Use o código impresso na etiqueta.</span>}
            </div>
          )}
        </div>
        {erro && <Aviso tipo="err">{erro}</Aviso>}
        {estado === 'parada' && (
          <button className="btn primario" onClick={abrirCamera}>
            <Camera size={20} /> Abrir câmera
          </button>
        )}
        <label className="btn secundario" style={{ cursor: 'pointer' }}>
          <ImageIcon size={20} /> Ler de uma foto
          <input type="file" accept="image/*" hidden onChange={(e) => lerFoto(e.target.files?.[0])} />
        </label>
        <button className="btn link" onClick={() => nav.substituir({ t: 'codigo' })}>
          Digitar o código
        </button>
        <Aviso tipo="info">
          <b>Demonstração:</b> no aparelho simulado, toque em <b>Simular leitura do QR</b> na etiqueta.
          <button type="button" className="acao so-celular" onClick={() => canal.emitir({ tipo: 'abrir_sim' })}>
            Abrir aparelho simulado
          </button>
        </Aviso>
      </main>
    </div>
  );
}

// ---------- Código digitado ----------
export function DigitarCodigo({ nav }: { nav: Nav }) {
  const [id, setId] = useState('PRS-');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const idN = id.toUpperCase().trim();
    if (!/^PRS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(idN)) return setErro('O ID tem o formato PRS-XXXX-XXXX.');
    if (normalizarCodigo(codigo).length !== 16) return setErro('O código de pareamento tem 16 letras e números.');
    nav.substituir({ t: 'conectar', id: idN, codigo, origem: SIM });
  };

  return (
    <div className="app">
      <Topo titulo="Código da etiqueta" voltar={nav.voltar} />
      <form className="conteudo" onSubmit={enviar}>
        <p className="muted" style={{ margin: 0 }}>Os dois dados estão na etiqueta lateral do aparelho, abaixo do QR code.</p>
        <div className="campo">
          <label htmlFor="f-id">ID do aparelho</label>
          <input id="f-id" className="codigo" value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" autoCapitalize="characters" placeholder="PRS-XXXX-XXXX" />
        </div>
        <div className="campo">
          <label htmlFor="f-cod">Código de pareamento</label>
          <input id="f-cod" className="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoComplete="off" autoCapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX" />
        </div>
        {erro && <div className="erro-campo" role="alert">{erro}</div>}
        <Aviso tipo="info">O código fica só neste celular e nunca é enviado pela rede. O aparelho confere uma prova criptográfica dele.</Aviso>
        <div className="empurra" />
        <button className="btn primario" type="submit">Continuar</button>
      </form>
    </div>
  );
}

// ---------- Conectar (verificação mútua) ----------
type EtapaConexao = 'buscando' | 'verificando' | 'ok' | 'erro';

export function Conectar({ nav, id, codigo, origem }: { nav: Nav; id: string; codigo: string; origem: Origem }) {
  const [etapa, setEtapa] = useState<EtapaConexao>('buscando');
  const [erro, setErro] = useState('');
  const [info, setInfo] = useState<{ firmware: string; token: string; nome: string } | null>(null);
  const [nome, setNome] = useState('');
  const [falhaEm, setFalhaEm] = useState<EtapaConexao>('buscando');
  const iniciou = useRef(false);

  useEffect(() => {
    if (iniciou.current) return;
    iniciou.current = true;
    (async () => {
      const t = transporte(id, origem);
      const c = new ClienteAparelho(t);
      let parte: EtapaConexao = 'buscando';
      try {
        const i = await c.info();
        parte = 'verificando';
        setEtapa('verificando');
        const r = await c.parearEtiqueta(id, codigo, nomeDoCelular());
        const cfg = await new ClienteAparelho(t, r.token).config();
        const existente = loja.obter(id);
        const sugestao = existente?.nome ?? NOME_MODO[cfg.modo];
        setInfo({ firmware: i.firmware, token: r.token, nome: sugestao });
        setNome(sugestao);
        setEtapa('ok');
      } catch (e) {
        setErro(parte === 'buscando' ? 'Aparelho não encontrado na rede. Confira se ele está ligado e com Wi-Fi.' : mensagemErro(e));
        setFalhaEm(parte);
        setEtapa('erro');
      }
    })();
  }, [id, codigo, origem]);

  const concluir = (e: FormEvent) => {
    e.preventDefault();
    if (!info) return;
    loja.salvar({ id, nome: nome.trim() || info.nome, token: info.token, escopo: 'cliente', origem, desde: Date.now() });
    nav.raiz({ t: 'aparelho', id, aba: 'painel' });
  };

  const itens: { k: EtapaConexao; texto: string }[] = [
    { k: 'buscando', texto: 'Procurando o aparelho na rede' },
    { k: 'verificando', texto: 'Conferindo a etiqueta com o aparelho' },
    { k: 'ok', texto: 'Aparelho autenticado' },
  ];
  const ordem: EtapaConexao[] = ['buscando', 'verificando', 'ok'];
  const pos = ordem.indexOf(etapa === 'erro' ? falhaEm : etapa);

  return (
    <div className="app">
      <Topo titulo="Novo aparelho" voltar={nav.voltar} />
      <form className="conteudo" onSubmit={concluir}>
        <div className="card">
          <div className="muted pequeno">ID do aparelho</div>
          <div style={{ fontWeight: 800, fontSize: 18, fontFamily: 'ui-monospace, Menlo, monospace' }}>{id}</div>
          <div className="muted pequeno">Prospector III 560{info ? ` · firmware ${info.firmware}` : ''}</div>
        </div>
        <ol className="passos" aria-live="polite">
          {itens.map((it, i) => {
            const cls = etapa === 'erro' && i === pos ? 'falhou' : pos > i || etapa === 'ok' ? 'feito' : pos === i ? 'atual' : '';
            return (
              <li key={it.k} className={cls}>
                <span className="ic" aria-hidden="true">
                  {cls === 'feito' ? <Check size={16} /> : cls === 'falhou' ? <X size={16} /> : cls === 'atual' ? <Loader2 size={16} className="girando" /> : i + 1}
                </span>
                {it.texto}
              </li>
            );
          })}
        </ol>
        {etapa === 'erro' && <Aviso tipo="err">{erro}</Aviso>}
        {etapa === 'ok' && (
          <>
            <Aviso tipo="ok">Etiqueta confirmada. Este celular agora tem acesso de cliente a este aparelho.</Aviso>
            <div className="campo">
              <label htmlFor="f-nome">Nome do aparelho</label>
              <input id="f-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={30} placeholder="Ex.: Piscina do fundo" />
            </div>
          </>
        )}
        <div className="empurra" />
        {etapa === 'ok' && <button className="btn primario" type="submit">Concluir</button>}
        {etapa === 'erro' && (
          <button className="btn secundario" type="button" onClick={nav.voltar}>
            Voltar
          </button>
        )}
      </form>
    </div>
  );
}

// ---------- Instalador ----------
function useSimulador() {
  return useSyncExternalStore(simulador.ouvir, () => simulador.lista().map((a) => `${a.id}:${a.online()}`).join('|'));
}

export function InstaladorBuscar({ nav }: { nav: Nav }) {
  useSimulador();
  const encontrados = simulador.lista().filter((a) => a.online());
  return (
    <div className="app">
      <Topo titulo="Acesso do instalador" voltar={nav.voltar} />
      <main className="conteudo">
        <p className="muted" style={{ margin: 0 }}>Escolha o aparelho que você está instalando. Depois, você vai digitar o PIN que aparece no display dele.</p>
        <h2 className="secao">Aparelhos encontrados na rede</h2>
        {encontrados.length === 0 && <Aviso tipo="warn">Nenhum aparelho respondeu. Confira se ele está ligado e com Wi-Fi.</Aviso>}
        {encontrados.map((a) => (
          <button key={a.id} className="card clicavel" onClick={() => nav.ir({ t: 'inst_pin', id: a.id, origem: SIM })}>
            <div className="linha">
              <div>
                <div style={{ fontWeight: 700, fontFamily: 'ui-monospace, Menlo, monospace' }}>{a.id}</div>
                <div className="muted pequeno">
                  Prospector III 560 · modo {NOME_MODO[a.config.modo].toLowerCase()}
                  {loja.obter(a.id) ? ` · já pareado (${loja.obter(a.id)!.escopo})` : ''}
                </div>
              </div>
              <Router size={20} aria-hidden="true" />
            </div>
          </button>
        ))}
        <button className="btn link" onClick={() => nav.ir({ t: 'ip' })}>
          <Network size={18} /> Conectar a um aparelho real pelo IP
        </button>
      </main>
    </div>
  );
}

export function InstaladorPin({ nav, id, origem }: { nav: Nav; id: string; origem: Origem }) {
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Demonstração: simula o instalador apertando SEL 3 s e mostra o PIN do display na tela.
  const ap = origem.tipo === 'sim' ? simulador.obter(id) : undefined;
  const pinDemo = useSyncExternalStore(simulador.ouvir, () => ap?.pin?.valor ?? '');
  useEffect(() => {
    if (ap && !ap.pin) ap.entrarMenuInstalador();
  }, [ap]);

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pin)) return setErro('O PIN tem 6 números.');
    setEnviando(true);
    setErro('');
    try {
      const t = transporte(id, origem);
      const r = await new ClienteAparelho(t).parearPin(pin, nomeDoCelular());
      const cfg = await new ClienteAparelho(t, r.token).config();
      const existente = loja.obter(id);
      loja.salvar({ id, nome: existente?.nome ?? NOME_MODO[cfg.modo], token: r.token, escopo: 'instalador', origem, desde: Date.now() });
      nav.raiz({ t: 'aparelho', id, aba: 'ajustes' });
    } catch (err) {
      setErro(mensagemErro(err));
      setPin('');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="app">
      <Topo titulo="PIN do instalador" sub={id} voltar={nav.voltar} />
      <form className="conteudo" onSubmit={entrar}>
        <div className="card">
          <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>No aparelho (versão Wi-Fi), segure a tecla <b>SEL</b> por 3 segundos.</li>
            <li>Escolha o menu <b>Instalador</b>. O display mostra um PIN de 6 números.</li>
            <li>Digite o PIN abaixo. Ele vale por 5 minutos e só uma vez.</li>
          </ol>
        </div>
        <div className="campo">
          <label htmlFor="f-pin">PIN mostrado no display</label>
          <input
            id="f-pin"
            className="pin"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ''));
              setErro('');
            }}
            aria-describedby="pin-ajuda"
          />
          <span id="pin-ajuda" className="muted pequeno">Após 5 PINs errados, o aparelho bloqueia novas tentativas por 10 minutos.</span>
        </div>
        {erro && <Aviso tipo="err">{erro}</Aviso>}
        {origem.tipo === 'sim' && (
          <Aviso tipo="info">
            <b>Demonstração:</b> no aparelho real, o PIN aparece no display. Aqui o aparelho simulado já gerou um:
            {pinDemo ? (
              <>
                <div className="lcd" style={{ display: 'block', width: 'fit-content', fontSize: 22, padding: '4px 14px', margin: '8px 0 2px' }} aria-label={`PIN no display: ${pinDemo}`}>
                  {pinDemo}
                </div>
                <div>
                  <button
                    type="button"
                    className="acao"
                    onClick={() => {
                      setPin(pinDemo);
                      setErro('');
                    }}
                  >
                    Preencher PIN
                  </button>
                </div>
              </>
            ) : (
              <div>
                <button type="button" className="acao" onClick={() => ap?.entrarMenuInstalador()}>
                  Gerar novo PIN
                </button>
              </div>
            )}
          </Aviso>
        )}
        <div className="empurra" />
        <button className="btn primario" type="submit" disabled={enviando || pin.length !== 6}>
          <KeyRound size={20} /> {enviando ? 'Conferindo…' : 'Entrar como instalador'}
        </button>
      </form>
    </div>
  );
}

// ---------- Aparelho real (experimental) ----------
export function AdicionarIp({ nav }: { nav: Nav }) {
  const [url, setUrl] = useState('http://192.168.4.1');
  const [estado, setEstado] = useState<'' | 'buscando'>('');
  const [achado, setAchado] = useState<{ id: string; firmware: string } | null>(null);
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const origem: Origem = { tipo: 'http', url: url.trim() };

  const buscar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setAchado(null);
    setEstado('buscando');
    try {
      const i = await new ClienteAparelho(transporte('?', origem)).info();
      setAchado({ id: i.id, firmware: i.firmware });
    } catch {
      setErro('Nenhum Prospector respondeu neste endereço.');
    } finally {
      setEstado('');
    }
  };

  return (
    <div className="app">
      <Topo titulo="Aparelho real (IP)" sub="Experimental" voltar={nav.voltar} />
      <main className="conteudo">
        <Aviso tipo="warn">
          Para testes com o protótipo. O app publicado em HTTPS não consegue chamar um endereço <code>http://</code> local; abra o app servido pelo próprio aparelho ou rode a versão de desenvolvimento.
        </Aviso>
        <form className="campo" onSubmit={buscar}>
          <label htmlFor="f-url">Endereço do aparelho</label>
          <input id="f-url" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoComplete="off" />
          <button className="btn secundario" type="submit" disabled={estado === 'buscando'} style={{ marginTop: 6 }}>
            {estado === 'buscando' ? 'Procurando…' : 'Procurar aparelho'}
          </button>
        </form>
        {erro && <Aviso tipo="err">{erro}</Aviso>}
        {achado && (
          <>
            <Aviso tipo="ok">
              Encontrado: <b>{achado.id}</b> · firmware {achado.firmware}
            </Aviso>
            <div className="campo">
              <label htmlFor="f-cod-ip">Código de pareamento (cliente)</label>
              <input id="f-cod-ip" className="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" />
            </div>
            <button className="btn primario" disabled={normalizarCodigo(codigo).length !== 16} onClick={() => nav.substituir({ t: 'conectar', id: achado.id, codigo, origem })}>
              Parear como cliente
            </button>
            <button className="btn secundario" onClick={() => nav.substituir({ t: 'inst_pin', id: achado.id, origem })}>
              <Wrench size={18} /> Entrar com PIN de instalador
            </button>
          </>
        )}
      </main>
    </div>
  );
}
