import { Cpu } from 'lucide-react';
import { useEffect, useState } from 'react';
import { lerQr } from './api/crypto';
import type { Nav, Tela } from './nav';
import { AparelhoTela, Diagnostico, Manual } from './screens/Aparelho';
import { Lista } from './screens/Aparelhos';
import { AdicionarIp, Conectar, DigitarCodigo, Escanear, Inicio, InstaladorBuscar, InstaladorPin } from './screens/Pareamento';
import { PainelSimulador } from './sim/PainelSimulador';
import { simulador } from './sim/registry';
import { canal, loja } from './store';

const base = (): Tela => (loja.lista().length ? { t: 'lista' } : { t: 'inicio' });

export default function App() {
  const [pilha, setPilha] = useState<Tela[]>(() => [base()]);
  const [simAberto, setSimAberto] = useState(false);
  // muda a chave para remontar telas de pareamento quando a mesma tela é aberta de novo
  const [chave, setChave] = useState(0);

  const nav: Nav = {
    ir: (t) => {
      setChave((k) => k + 1);
      setPilha((p) => [...p, t]);
    },
    voltar: () => setPilha((p) => (p.length > 1 ? p.slice(0, -1) : [base()])),
    substituir: (t) => {
      setChave((k) => k + 1);
      setPilha((p) => [...p.slice(0, -1), t]);
    },
    raiz: (t) => {
      setChave((k) => k + 1);
      setPilha(t ? [base(), t] : [base()]);
    },
  };

  // "Simular leitura do QR" no aparelho simulado = leitura pela câmera.
  useEffect(
    () =>
      canal.ouvir((m) => {
        if (m.tipo === 'abrir_sim') return setSimAberto(true);
        const q = lerQr(m.texto);
        if (q) {
          setChave((k) => k + 1);
          setPilha((p) => [...p.filter((x) => x.t !== 'escanear' && x.t !== 'codigo'), { t: 'conectar', id: q.id, codigo: q.codigo, origem: { tipo: 'sim' } }]);
        }
      }),
    [],
  );

  const tela = pilha[pilha.length - 1];
  const conteudo = (() => {
    switch (tela.t) {
      case 'inicio':
        return <Inicio nav={nav} />;
      case 'lista':
        return <Lista nav={nav} />;
      case 'escanear':
        return <Escanear nav={nav} />;
      case 'codigo':
        return <DigitarCodigo nav={nav} />;
      case 'conectar':
        return <Conectar key={chave} nav={nav} id={tela.id} codigo={tela.codigo} origem={tela.origem} />;
      case 'inst_buscar':
        return <InstaladorBuscar nav={nav} />;
      case 'inst_pin':
        return <InstaladorPin key={chave} nav={nav} id={tela.id} origem={tela.origem} />;
      case 'ip':
        return <AdicionarIp nav={nav} />;
      case 'aparelho':
        return <AparelhoTela key={tela.id} nav={nav} id={tela.id} aba={tela.aba} />;
      case 'manual':
        return <Manual nav={nav} id={tela.id} />;
      case 'diagnostico':
        return <Diagnostico nav={nav} id={tela.id} />;
    }
  })();

  const reiniciarDemo = () => {
    loja.lista().forEach((p) => loja.remover(p.id));
    simulador.reiniciarTudo();
    setSimAberto(false);
    setPilha([{ t: 'inicio' }]);
  };

  return (
    <div className="shell">
      <aside className="intro">
        <div className="marca">Santhiago Tecnologias</div>
        <h1>Prospector III 560 no celular</h1>
        <p>Demonstração do app Wi-Fi. O celular ao centro é o app; ao lado está um aparelho simulado, que faz o papel da placa até o hardware ficar pronto.</p>
        <ol>
          <li>No app, toque em <b>Escanear QR da etiqueta</b>.</li>
          <li>No aparelho simulado, toque em <b>Simular leitura do QR</b>.</li>
          <li>Veja o painel, ligue a bomba no manual, mude o clima para <b>Geada</b> ou solte um sensor.</li>
          <li>Para o instalador: <b>Sou instalador</b>, depois <b>SEL 3 s</b> no aparelho e digite o PIN do display.</li>
        </ol>
        <p className="nota">Funciona na rede local, sem conta e sem nuvem. Os dados desta demonstração ficam só neste navegador.</p>
      </aside>
      <button className="fab" onClick={() => setSimAberto(true)}>
        <Cpu size={18} /> Demonstração: abrir aparelho simulado
      </button>
      <div className="phone">{conteudo}</div>
      <div className={`simcol ${simAberto ? 'aberto' : ''}`}>
        <PainelSimulador fechar={() => setSimAberto(false)} reiniciarDemo={reiniciarDemo} />
      </div>
    </div>
  );
}
