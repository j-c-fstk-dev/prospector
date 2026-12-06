# Prospector III 560: app Wi-Fi (demonstração)

PWA para acompanhar e controlar o Prospector III 560 pela rede local, com dois perfis (cliente e instalador) e pareamento seguro sem conta.

Enquanto a placa com Wi-Fi não fica pronta, o app traz um **aparelho simulado** que responde pela mesma API que o aparelho real vai ter. O contrato está em [`../docs/API_LOCAL.md`](../docs/API_LOCAL.md).

## Rodar

```bash
cd app-wifi
npm install
npm run dev
```

Abre em `http://localhost:5174`. No mesmo Wi-Fi, o celular também acessa pelo IP do computador.

## Builds

| Comando | Saída | Uso |
|---|---|---|
| `npm run build` | `dist/` | PWA instalável (manifest + service worker). Publicar em um subdomínio, ex.: `app.santhtec.com.br`. |
| `npm run build:single` | `dist-single/index.html` | Um arquivo único, para apresentar por link. Sem service worker. |
| `npm run lint` | - | Checagem de tipos. |

## Roteiro de demonstração

1. **Escanear QR da etiqueta**, depois **Simular leitura do QR** no aparelho simulado.
2. Painel: temperaturas, bomba e o motivo dela estar ligada ou desligada.
3. **Controle manual**: ligar ou desligar por 15, 30 ou 60 min.
4. No simulador: clima **Geada** e velocidade **60×** para ver o anticongelamento. **Wi-Fi fora** e **Sensor solto** mostram os alertas.
5. Instalador: **Sou instalador**, escolher o aparelho, **SEL 3 s** no simulador e digitar o PIN do display. Os diferenciais ficam editáveis e aparece o **Diagnóstico**.
6. **Trocar segredo** (instalador) e confirmar com SEL no aparelho: todos os celulares são desconectados.

## Estrutura

```
src/
  api/contract.ts      tipos e faixas do contrato (referência do firmware)
  api/crypto.ts        código da etiqueta, HMAC, SHA-256
  api/transport.ts     HTTP (aparelho real) e simulado; registro das chamadas
  api/client.ts        cliente da API e pareamento com prova mútua
  sim/device.ts        aparelho simulado: lógica do manual + física + API
  sim/registry.ts      aparelhos de demonstração e relógio da simulação
  sim/PainelSimulador  display, teclas, etiqueta e cenários
  screens/             telas do app (pareamento, lista, painel, ajustes...)
  store.ts             aparelhos pareados neste celular (localStorage)
```

## Para a Play Store

O app fala com o aparelho pela rede local, então uma TWA (que só abre uma URL HTTPS) não resolve. O caminho indicado é **Capacitor**: o mesmo código React vira um app Android nativo, com acesso à rede local. Ver a seção 5 de `docs/PLANO_WIFI.md`.
