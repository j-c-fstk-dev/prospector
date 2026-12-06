import { QrCode, RotateCcw, ScanLine, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { montarQr } from '../api/crypto';
import { apiLog } from '../api/transport';
import { canal } from '../store';
import { CENARIOS, type Cenario } from './device';
import { simulador } from './registry';

let versao = 0;
simulador.ouvir(() => versao++);
apiLog.ouvir(() => versao++);
const usarVersao = () =>
  useSyncExternalStore(
    (f) => {
      const a = simulador.ouvir(f);
      const b = apiLog.ouvir(f);
      return () => {
        a();
        b();
      };
    },
    () => versao,
  );

export function PainelSimulador(props: { fechar: () => void; reiniciarDemo: () => void }) {
  usarVersao();
  const lista = simulador.lista();
  const [sel, setSel] = useState(lista[0]?.id ?? '');
  const ap = simulador.obter(sel) ?? lista[0];
  const [qr, setQr] = useState('');
  const [, forcar] = useState(0);
  const mexer = (f: () => void) => {
    f();
    forcar((x) => x + 1);
  };

  useEffect(() => {
    if (!ap) return;
    QRCode.toDataURL(montarQr(ap.id, ap.codigo), { margin: 1, width: 192, color: { dark: '#0A2540', light: '#FFFFFF' } })
      .then(setQr)
      .catch(() => setQr(''));
  }, [ap?.id, ap?.codigo]);

  if (!ap) return null;
  const [l1, l2] = ap.display();
  const linhas = apiLog.linhas().slice(0, 14);

  const simularLeitura = () => {
    canal.emitir({ tipo: 'qr', texto: montarQr(ap.id, ap.codigo) });
    props.fechar();
  };

  return (
    <section className="sim" aria-label="Aparelho simulado">
      <div className="sim-cab">
        <h2>Aparelho simulado</h2>
        <button className="chip fechar" onClick={props.fechar} aria-label="Fechar aparelho simulado">
          <X size={16} /> Fechar
        </button>
      </div>
      <p className="muted pequeno" style={{ margin: '-6px 0 0' }}>
        Faz o papel da placa com Wi-Fi enquanto o hardware não está pronto. Responde pela mesma API que o aparelho real vai ter.
      </p>

      <div className="chips" role="group" aria-label="Escolher aparelho">
        {lista.map((a) => (
          <button key={a.id} className="chip" aria-pressed={a.id === ap.id} onClick={() => setSel(a.id)}>
            {a.id}
          </button>
        ))}
      </div>

      <div className="caixa">
        <div className="modelo">
          <span>PROSPECTOR III 560</span>
          <span>Wi-Fi</span>
        </div>
        <div className="lcd" aria-live="polite" aria-label={`Display: ${l1} ${l2}`}>
          {l1.padEnd(16).slice(0, 16)}
          {'\n'}
          {l2.padEnd(16).slice(0, 16)}
        </div>
        <div className="teclas">
          {ap.trocaPendente ? (
            <>
              <button onClick={() => ap.confirmarTroca()}>SEL · confirmar</button>
              <button onClick={() => ap.sairMenu()}>▼ · cancelar</button>
            </>
          ) : ap.pin ? (
            <>
              <button onClick={() => ap.entrarMenuInstalador()}>SEL · novo PIN</button>
              <button onClick={() => ap.sairMenu()}>▼ · sair do menu</button>
            </>
          ) : (
            <button onClick={() => ap.entrarMenuInstalador()}>SEL 3 s · menu instalador</button>
          )}
        </div>
        <div className="leds">
          <span>
            <span className={`led ${ap.bomba ? 'on' : ''}`} />
            Bomba
          </span>
          <span>
            <span className={`led wifi ${ap.online() ? 'on' : ''}`} />
            Wi-Fi
          </span>
        </div>
      </div>

      <div className="etiqueta">
        {qr ? <img src={qr} alt={`QR de pareamento do aparelho ${ap.id}`} /> : <QrCode size={96} aria-hidden="true" />}
        <div className="txt">
          <div className="muted">Etiqueta lateral</div>
          <div>ID</div>
          <code>{ap.id}</code>
          <div>Código de pareamento</div>
          <code>{ap.codigo}</code>
        </div>
      </div>
      <button className="btn sol" onClick={simularLeitura}>
        <ScanLine size={18} /> Simular leitura do QR
      </button>

      <div>
        <h2 className="secao" style={{ marginBottom: 6 }}>
          Clima
        </h2>
        <div className="chips" role="group" aria-label="Clima">
          {(Object.keys(CENARIOS) as Cenario[]).map((c) => (
            <button
              key={c}
              className="chip"
              aria-pressed={ap.cenario === c}
              onClick={() => mexer(() => (ap.cenario = c))}
            >
              {CENARIOS[c].nome}
            </button>
          ))}
        </div>
      </div>
      <div>
        <h2 className="secao" style={{ marginBottom: 6 }}>
          Provocar problemas
        </h2>
        <div className="chips">
          <button
            className="chip"
            aria-pressed={ap.wifiDesligado}
            onClick={() => mexer(() => (ap.wifiDesligado = !ap.wifiDesligado))}
          >
            Wi-Fi fora
          </button>
          <button
            className="chip"
            aria-pressed={ap.falhaS1}
            onClick={() =>
              mexer(() => {
                ap.falhaS1 = !ap.falhaS1;
                ap.controlar();
              })
            }
          >
            Sensor S1 solto
          </button>
          <button
            className="chip"
            aria-pressed={ap.falhaS2}
            onClick={() =>
              mexer(() => {
                ap.falhaS2 = !ap.falhaS2;
                ap.controlar();
              })
            }
          >
            Sensor S2 solto
          </button>
        </div>
      </div>
      <div>
        <h2 className="secao" style={{ marginBottom: 6 }}>
          Velocidade do tempo
        </h2>
        <div className="chips" role="group" aria-label="Velocidade da simulação">
          {[1, 10, 60].map((v) => (
            <button key={v} className="chip" aria-pressed={simulador.velocidade() === v} onClick={() => simulador.setVelocidade(v)}>
              {v}×
            </button>
          ))}
        </div>
      </div>

      <div>
        <h2 className="secao" style={{ marginBottom: 6 }}>
          Chamadas da API local
        </h2>
        <div className="log" aria-label="Últimas chamadas da API">
          {linhas.length === 0 && <div>Nenhuma chamada ainda.</div>}
          {linhas.map((l, i) => (
            <div key={i} className={l.status === 'offline' ? 'off' : l.status >= 400 ? 's4' : 's2'}>
              {new Date(l.em).toLocaleTimeString('pt-BR')} {l.metodo.padEnd(4)} {l.rota} {l.status === 'offline' ? 'sem resposta' : l.status}
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn secundario" style={{ fontSize: 13 }} onClick={() => ap.resetFabrica()}>
          Restaurar fábrica
        </button>
        <button className="btn secundario" style={{ fontSize: 13 }} onClick={props.reiniciarDemo}>
          <RotateCcw size={16} /> Reiniciar demo
        </button>
      </div>
    </section>
  );
}
