# API local do Prospector III 560 (v1)

Documento para a equipe de hardware e firmware. Define como o app fala com o aparelho na rede local.

A referência executável é o simulador em `app-wifi/src/sim/device.ts`: ele implementa exatamente este contrato e a lógica de controle do manual. Os tipos estão em `app-wifi/src/api/contract.ts`. Se o firmware responder igual ao simulador, o app funciona sem mudanças.

## 1. Rede

| Situação | Como o app chega ao aparelho |
|---|---|
| Primeira instalação | O aparelho cria a rede `PROSPECTOR-XXXX` (modo ponto de acesso) e responde em `http://192.168.4.1`. |
| Uso diário | O aparelho entra no Wi-Fi da casa e anuncia `prospector-<id>.local` por mDNS (serviço `_prospector._tcp`). |

- Todas as rotas usam JSON (`Content-Type: application/json`) em HTTP na porta 80.
- Se o app for servido de outro endereço (ex.: site em HTTPS), o aparelho precisa responder CORS, inclusive no `OPTIONS`:
  `Access-Control-Allow-Origin`, `Access-Control-Allow-Headers: Authorization, Content-Type`, `Access-Control-Allow-Methods: GET, POST, PUT` e `Access-Control-Allow-Private-Network: true`.
- Limitação conhecida: um app publicado em HTTPS não consegue chamar `http://` local (o navegador bloqueia). Para a versão final, avaliar servir o app pelo próprio aparelho, usar HTTPS no aparelho ou empacotar o app com Capacitor.

## 2. Etiqueta e segredo de fábrica

Cada aparelho sai de fábrica com:

- **ID público**: `PRS-XXXX-XXXX`. Aparece na etiqueta, no mDNS e em `/api/info`.
- **Código de pareamento**: 16 caracteres do alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (sem I, L, O, 0 e 1), impresso como `XXXX-XXXX-XXXX-XXXX`. São cerca de 79 bits de entropia.
- **QR code** com o texto `PRS1:<ID>:<CODIGO>`, por exemplo `PRS1:PRS-7K2F-9QXM:KC3Y-FV5J-BZAC-H8YU`.

O firmware **não guarda o código**, só a chave derivada:

```
chave = SHA-256( "prospector-pair-v1:" + código sem hífens, em maiúsculas )   // 32 bytes
```

Guardar a chave e os hashes de token na NVS criptografada do ESP32.

## 3. Pareamento

### 3.1 Cliente (etiqueta)

O código nunca trafega pela rede. Os dois lados provam que conhecem a chave (prova mútua).

1. `GET /api/info` devolve um `nonce` (16 bytes em hex, válido por 60 s, uso único).
2. O app gera `clientNonce` (16 bytes em hex) e calcula:
   `prova = HMAC-SHA256(chave, "pair|" + id + "|" + nonce + "|" + clientNonce)`, em hex.
3. `POST /api/pair` com `{ "metodo": "etiqueta", "nonce", "clientNonce", "prova", "celular" }`.
4. O aparelho confere a prova em tempo constante. Se estiver certa, devolve:
   `{ "token", "escopo": "cliente", "provaAparelho" }`, com
   `provaAparelho = HMAC-SHA256(chave, "device|" + id + "|" + clientNonce + "|" + nonce)`.
5. O app confere `provaAparelho`. Se não bater, descarta o token: não é o aparelho daquela etiqueta.

### 3.2 Instalador (PIN no display)

1. No aparelho: tecla SEL por 3 s, menu Instalador. O display mostra um PIN de 6 dígitos aleatório, válido por 5 minutos e de uso único.
2. `GET /api/info` para obter o `nonce`.
3. `POST /api/pair` com `{ "metodo": "pin", "nonce", "pin", "celular" }`.
4. Resposta: `{ "token", "escopo": "instalador" }`.

### 3.3 Regras comuns

- Token: 32 bytes aleatórios em hex. O aparelho guarda só `SHA-256(token)`, com escopo, nome do celular e data.
- Sugestão: até 8 celulares por aparelho; ao passar disso, remover o mais antigo.
- **Bloqueio**: 5 provas ou PINs errados seguidos bloqueiam `/api/pair` por 10 minutos (resposta 429 com `ate`).
- Todas as outras rotas exigem `Authorization: Bearer <token>`.

## 4. Rotas

| Método | Rota | Escopo | Resposta |
|---|---|---|---|
| GET | `/api/info` | público | `{ id, modelo, firmware, api: 1, nonce }` |
| POST | `/api/pair` | público (com bloqueio) | `{ token, escopo, provaAparelho? }` |
| GET | `/api/status` | cliente | ver 4.1 |
| GET | `/api/config` | cliente | ver 4.2 |
| PUT | `/api/config` | cliente ou instalador, por campo | configuração completa atualizada |
| POST | `/api/bomba` | cliente | status atualizado |
| GET | `/api/diagnostico` | instalador | ver 4.4 |
| POST | `/api/unpair` | cliente | `{ ok: true }` (revoga o próprio token) |
| POST | `/api/segredo/rotacionar` | instalador | `202 { pendente: true }` |

### 4.1 `GET /api/status`

```json
{
  "s1": 38.2, "s2": 27.1,
  "bomba": true, "motivo": "diferencial",
  "modo": "piscina", "tempMax": 30, "difLiga": 8, "difDesliga": 4,
  "manual": null,
  "alertas": [],
  "rssi": -58, "agora": 1796516509000
}
```

- `s1`/`s2`: °C com uma casa decimal, ou `null` se o sensor estiver aberto ou em curto. No modo termostato `s2` é `null`.
- `motivo`: `diferencial`, `diferencial_baixo`, `aguardando`, `temp_max`, `antigelo`, `alivio`, `manual`, `termostato_aquecendo`, `termostato_ok`, `falha_sensor`.
- `manual`: `{ ligada, ate }` (epoch ms) enquanto o controle manual estiver ativo.
- `alertas`: lista de `{ codigo, nivel }`, com `codigo` em `falha_s1`, `falha_s2`, `antigelo`, `alivio`, `manual_ativo` e `nivel` em `info`, `atencao`, `falha`.

### 4.2 Configuração

```json
{ "modo": "piscina", "tempMax": { "piscina": 30, "boiler": 50, "termostato": 50 }, "difLiga": 8, "difDesliga": 4, "display": "temporizado" }
```

No `PUT`, envie só os campos que mudaram. O aparelho valida tudo de novo:

| Campo | Faixa | Quem altera |
|---|---|---|
| `modo` | piscina, boiler, termostato | cliente e instalador |
| `tempMax.piscina` | 10 a 37 °C | cliente e instalador |
| `tempMax.boiler` | 10 a 70 °C | cliente e instalador |
| `tempMax.termostato` | 20 a 90 °C | cliente e instalador |
| `difLiga` | 2 a 10 °C | instalador |
| `difDesliga` | 2 a 8 °C, e menor que `difLiga` | instalador |
| `display` | sempre, temporizado | instalador |

Cada alteração aceita incrementa o contador de **intervenções** (o mesmo do menu 6 do manual) e gera um evento.

### 4.3 `POST /api/bomba`

`{ "acao": "ligar" | "desligar", "minutos": 15 | 30 | 60 }` ou `{ "acao": "auto" }`.

- O manual sempre tem tempo limite e volta ao automático sozinho.
- **Anticongelamento e alívio continuam valendo durante o manual**: podem ligar a bomba mesmo com "desligar".
- Com falha de sensor, a bomba fica desligada.

### 4.4 `GET /api/diagnostico`

`{ firmware, intervencoes, sensores: { s1, s2 }, rele, rssi, celulares: [...], eventos: [{ em, tipo, texto }] }`. Sem códigos nem tokens.

### 4.5 Troca de segredo

1. O app (instalador) chama `POST /api/segredo/rotacionar`.
2. O display mostra `TROCAR SEGREDO?`. O pedido expira em 2 minutos.
3. **Só com SEL no aparelho** a troca acontece: novo código, todos os tokens apagados. É preciso imprimir uma etiqueta nova (ou mostrar o novo código no display).

## 5. Erros

`{ "erro": "<código>", "detalhe"?: "...", "ate"?: <epoch ms> }`

| HTTP | `erro` | Quando |
|---|---|---|
| 400 | `pedido_invalido` | JSON ou campo desconhecido |
| 401 | `credencial_invalida` | prova, PIN ou nonce errado ou vencido |
| 401 | `nao_autorizado` | token ausente ou revogado |
| 403 | `proibido` | cliente tentando campo de instalador |
| 404 | `nao_encontrado` | rota inexistente |
| 422 | `fora_da_faixa` | valor fora da faixa |
| 429 | `bloqueado` | 5 tentativas erradas; `ate` diz até quando |

## 6. Lógica de controle (resumo do manual, como implementada no simulador)

- **Piscina e boiler**: liga quando `S1 - S2 >= difLiga`, desliga quando `S1 - S2 <= difDesliga`. Para ao atingir `tempMax` em S2 e volta 1 °C abaixo (histerese de 1 °C).
- **Anticongelamento**: liga com S1 a 4 °C ou menos, desliga com S1 a 9 °C.
- **Alívio**: com S2 no máximo, liga se S1 chegar a 60 °C (piscina) ou 80 °C (boiler) e desliga 1 °C abaixo.
- **Termostato**: só S1. Liga com `S1 <= tempMax - 4` e desliga com `S1 >= tempMax`.
- **Falha de sensor** (aberto ou curto): bomba desligada e alerta.

Pontos a confirmar com o fundador: o limite de alívio do boiler (o manual cita 60 °C e 80 °C em lugares diferentes) e se a histerese de 1 °C vale também para o termostato.
