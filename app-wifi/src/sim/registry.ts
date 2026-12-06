// Aparelhos simulados da demonstração: criação, relógio e persistência.
import { DispositivoSim, type EstadoSalvo } from './device';

const CHAVE = 'prospector-sim-v1';
const ouvintes = new Set<() => void>();
let aparelhos: DispositivoSim[] = [];
let velocidade = 1; // passos de física por segundo real
let ultimoSalvo = 0;

const avisar = () => ouvintes.forEach((f) => f());

function salvar(forcar = false) {
  const agora = Date.now();
  if (!forcar && agora - ultimoSalvo < 3000) return;
  ultimoSalvo = agora;
  try {
    localStorage.setItem(CHAVE, JSON.stringify(aparelhos.map((a) => a.salvar())));
  } catch {
    /* armazenamento indisponível: a demo funciona só em memória */
  }
}

function aoMudar() {
  avisar();
  salvar(true);
}

function carregar() {
  try {
    const raw = localStorage.getItem(CHAVE);
    if (raw) {
      const lista = JSON.parse(raw) as EstadoSalvo[];
      if (Array.isArray(lista) && lista.length) {
        aparelhos = lista.map((s) => new DispositivoSim(s, aoMudar));
        return;
      }
    }
  } catch {
    /* ignora estado corrompido */
  }
  aparelhos = [
    DispositivoSim.novo('PRS-7K2F-9QXM', 'piscina', 38, 27, 'sol_forte', aoMudar),
    DispositivoSim.novo('PRS-A1B9-4TRW', 'boiler', 31, 46, 'sol_fraco', aoMudar),
  ];
  salvar(true);
}

carregar();

setInterval(() => {
  for (let i = 0; i < velocidade; i++) aparelhos.forEach((a) => a.passo());
  avisar();
  salvar();
}, 1000);

export const simulador = {
  lista: () => aparelhos,
  obter: (id: string) => aparelhos.find((a) => a.id === id),
  ouvir(f: () => void) {
    ouvintes.add(f);
    return () => {
      ouvintes.delete(f);
    };
  },
  velocidade: () => velocidade,
  setVelocidade(v: number) {
    velocidade = v;
    avisar();
  },
  // Volta a demonstração ao início: aparelhos novos, etiquetas novas.
  reiniciarTudo() {
    try {
      localStorage.removeItem(CHAVE);
    } catch {
      /* nada */
    }
    carregar();
    avisar();
  },
};
