# Prospector III 560: conectividade Wi-Fi (demo local)

Status: decisões confirmadas. Demo navegável em `app-wifi/` (ver o README dela). Contrato da API em `docs/API_LOCAL.md`.

## 1. Decisões

| Tema | Decisão |
|---|---|
| Escopo | Demo local. Sem nuvem e sem contas de usuário nesta fase. |
| Hardware | Equipe de hardware desenvolve o aparelho com módulo Wi-Fi. Nossa parte é o software: firmware da interface, pareamento e aplicativo. |
| Marca | Santhiago Tecnologias. |
| Bomba | 1,5 HP. |
| Perfis | Cliente (uso diário) e Instalador (configuração completa). |
| Permissões | Cliente altera modo e temperatura máxima. Instalador altera tudo, inclusive diferenciais e display. |
| Proteções no manual | Anticongelamento e alívio continuam ativos durante o controle manual. |
| Acesso | Sem conta. Cada celular é pareado com um ou mais aparelhos específicos. |
| Custo | Aplicativo gratuito, distribuído junto com o aparelho. |

## 2. Pareamento e segurança (proposta)

Objetivo: só quem está fisicamente com o aparelho (ou com a etiqueta dele) consegue parear. Nenhum aparelho pode ser acessado por um celular qualquer.

**Segredo por aparelho.** Cada aparelho sai de fábrica com um ID público (ex.: `PRS-7K2F-9QXM`) e um código de pareamento aleatório de 16 caracteres (ex.: `KC3Y-FV5J-BZAC-H8YU`, cerca de 79 bits). Os dois vão impressos na etiqueta, junto com um QR code. O ESP32 guarda só uma chave derivada do código, nunca o código.

**Pareamento do cliente (primeira vez):**
1. O cliente escaneia o QR da etiqueta com o app.
2. O app conecta ao aparelho (ponto de acesso no pareamento inicial, ou rede local).
3. O aparelho prova que conhece o segredo com um desafio (HMAC), e o app confirma.
4. O aparelho gera um **token de sessão** para aquele celular e guarda apenas o hash dele.
5. O app guarda o token e a lista de aparelhos pareados no próprio celular.

**Pareamento do instalador:**
- O aparelho mostra um **PIN de 6 dígitos** no display, válido por 5 minutos e de uso único, ao entrar no menu de instalador (tecla SEL por 3 s, como no manual).
- Quem está fisicamente no aparelho gera o PIN. Não precisa de conta nem de QR extra.
- O token do instalador tem escopo de instalador, com acesso a todos os parâmetros.

**Proteções adicionais:**
- Limite de tentativas erradas (ex.: 5 tentativas, depois bloqueio de 10 min).
- Botão de "trocar segredo" no menu do aparelho. Invalida o QR antigo e todos os tokens de celulares.
- Botão de "desparear" no app, que revoga o token daquele celular.
- Se o celular for perdido, o cliente pareia de novo com o QR da etiqueta. Não há recuperação de conta porque não há conta.

**Limite conhecido:** quem tiver foto da etiqueta pode parear. Por isso a etiqueta deve ser tratada como credencial, e o botão de trocar segredo deve ser explicado no manual.

**Transporte:** na rede local, o tráfego HTTP é em texto claro. Para demo é aceitável. Antes de produção, avaliar HTTPS com certificado no ESP32.

## 3. Contrato de API local (fica igual na demo e no aparelho real)

Para a demo, o aplicativo fala com um **simulador** que implementa esta mesma API. Assim, o app não depende da placa estar pronta e a equipe de hardware recebe um contrato claro.

| Método | Rota | Uso | Escopo |
|---|---|---|---|
| GET | `/api/info` | Modelo, firmware, ID do aparelho | público |
| POST | `/api/pair` | Pareamento com QR (desafio) ou PIN de instalador | público (com limite) |
| POST | `/api/unpair` | Revoga o token do celular | cliente |
| GET | `/api/status` | Temp. S1 e S2, bomba, modo, alertas | cliente |
| POST | `/api/bomba` | Ligar/desligar manual com tempo limite | cliente |
| GET | `/api/config` | Modo, temp. máxima, diferenciais | cliente |
| PUT | `/api/config` | Alterar parâmetros (dentro das faixas) | instalador (modo, temp. máxima e diferenciais podem ser cliente, a definir) |
| GET | `/api/intervencoes` | Contador de intervenções | instalador |
| POST | `/api/segredo/rotacionar` | Troca o segredo (exige confirmação no aparelho) | instalador |

Header: `Authorization: Bearer <token>`.

**Faixas de validação** (vindas do manual, valem no app e no firmware):
- Piscina: temperatura máxima 10–37 °C (padrão 30 °C).
- Boiler: temperatura máxima 10–70 °C (padrão 50 °C).
- Diferencial liga bomba: 2–10 °C (padrão 8 °C).
- Diferencial desliga bomba: 2–8 °C (padrão 4 °C).
- Termostato: temperatura máxima 20–90 °C (padrão 50 °C), histerese 4 °C.

## 4. Potência e dados do produto

- Bomba: até 1,5 HP em 220 V.
- Carga resistiva: até 16 A.
- Alimentação: 100 a 240 V.
- Sensores: 2 × NTC 10K, precisão de 1%.

Pendências de texto (não bloqueiam o software):
- O manual PDF traz "Santiago Tecnologias" e também "1 HP" na seção de conexão. A grafia correta é Santhiago. O PDF precisa de revisão em uma nova emissão.

## 5. Próximos passos

1. ~~Revisar o modelo de pareamento da seção 2.~~ Aprovado.
2. ~~Blueprint das telas (cliente e instalador).~~ Feito.
3. ~~Simulador da API e PWA conectada a ele.~~ Feito em `app-wifi/`.
4. Entregar `docs/API_LOCAL.md` para a equipe de hardware.
5. Testes com o aparelho real quando o módulo estiver pronto.
6. Empacotamento para Play Store. Como o app acessa a rede local do aparelho, a opção provável é Capacitor (app nativo), não TWA. Confirmar antes.
