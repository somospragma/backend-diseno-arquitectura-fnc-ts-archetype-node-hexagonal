# Perfil BIAN v14: Service Domain CurrentAccount

- **Service Domain (SD)**: `CurrentAccount`
- **Control Record (CR) implementado**: `CurrentAccountFacility`
- **Fuente fijada**: `contracts/bian/SOURCE` (repo `bian-official/public`, release 14.0.0, commit
  `d8f05a0ed600c6574f3d3bcaba031997900c03d8`, con sha256 de cada archivo). Los archivos son
  `contracts/bian/CurrentAccount.yaml` (OpenAPI 3) y `contracts/bian/asyncapi/CurrentAccount.yaml`
  (AsyncAPI 3.0).

## Operaciones del CR

La ruta oficial se monta bajo `/bian/v14` (p. ej. `/bian/v14/CurrentAccount/Initiate`); el test de
contrato compara la parte oficial, sin el prefijo.

| Operacion (operationId) | Metodo y ruta oficial | Caso de uso (base / tras `--bian`) | Estado |
|---|---|---|---|
| `CurrentAccountFacility/Initiate` | `POST /CurrentAccount/Initiate` | `CreateAccountUseCase` / `InitiateCurrentAccountFacilityUseCase` | implementada (201) |
| `CurrentAccountFacility/Update` | `PUT /CurrentAccount/{currentaccountid}/Update` | `PatchAccountUseCase` / `ControlCurrentAccountFacilityUseCase` | implementada (200) |
| `CurrentAccountFacility/Control` | `PUT /CurrentAccount/{currentaccountid}/Control` | `PatchAccountUseCase` / `ControlCurrentAccountFacilityUseCase` | implementada (200, solo estado) |
| `CurrentAccountFacility/Retrieve` | `GET /CurrentAccount/{currentaccountid}/Retrieve` | `GetAccountUseCase` / `RetrieveCurrentAccountFacilityUseCase` | implementada (200) |

El YAML oficial solo declara `200` (y lo enlaza a `BadRequest`); el perfil responde 201 en
Initiate (creacion) y 200 en el resto. Errores: RFC 7807 (`application/problem+json`), igual que el REST.

## Propiedades usadas (subconjunto, nombres exactos del YAML)

| Propiedad BIAN | Campo de dominio | Nota |
|---|---|---|
| `CurrentAccountNumber.Account` | `id` | solo respuesta; en Initiate el id lo genera el servicio |
| `CustomerReference.ItemInventoryType` | `holderName` | carrier: el schema oficial no modela el nombre del titular |
| `AssociationReference.ContactPoint` | `email` | carrier; enmascarado en respuestas (PII) |
| `AccountType.Currentaccounttypevalues` | `accountType` | enum oficial en la entrada; la salida devuelve el valor guardado |
| `AccountCurrency` | (configuracion) | el dominio no guarda moneda: una moneda por despliegue (`BIAN_ACCOUNT_CURRENCY`); otra se rechaza con 400 |
| `AccountBalance.AssetHolding` / `CreditDebitIndicator` / `Type` | `balance` | carrier: `Balance` oficial no trae importe; se usa `AssetHolding` (decimal como string). `DBIT` con importe > 0 se rechaza (saldo no negativo) |
| `AccountStatus.Accountstatustypevalues` | `status` | `Enabled`=ACTIVE, `Disabled`=FROZEN, `Deleted`=CLOSED; `Proforma`/`Pending` -> 422 `ACC-422-010` |

Cualquier otra propiedad del schema oficial se rechaza (DTO estricto) con 400.

## Eventos AsyncAPI

`AccountOpened` (`ACCOUNT_CREATED`) -> `CurrentAccountFacility/Created`; `AccountUpdated`
(`ACCOUNT_UPDATED`) -> `CurrentAccountFacility/Updated` (`bian-events.ts`). `AccountDeleted` no
tiene canal BIAN. El ejemplo no publica estos canales: solo hay mapeo y test.

## BQs (Behavior Qualifiers) no implementados

AmountBlock, Booking, Charge, DebitandCredit, Deposit, Interest, IssuedDevice, Payment, Sweep.

## Renombre a nombres BIAN (opcion A)

`python3 scripts/apply-bian-profile.py --target <copia> [--dry-run] [--check] [--keep-rest]`:
renombra `accounts` -> `CurrentAccount` y `Account` -> `CurrentAccountFacility` con un mapa
explicito de identificadores (ver `TOKEN_MAP` en el script y la seccion "Perfil BIAN aplicado" que
agrega a `docs/glosario.md`), deja BIAN como entry point principal y elimina el REST simple (salvo
`--keep-rest`). Es idempotente (marca `.bian-profile-applied`) y falla con mensaje claro si falta
algo. Limitacion: el mensaje de `AccountNotFoundException` ("Account not found") tambien cambia de texto.

## Despliegue (el arquetipo no trae IaC)

Cablear una funcion Lambda con el artefacto `dist/handlers/bian.handler.mjs` (handler `handler`,
runtime `nodejs22.x`) detras de API Gateway REST (proxy) con estas 4 rutas bajo `/bian/v14`.
Ejemplo SAM:

```yaml
BianFunction:
  Type: AWS::Serverless::Function
  Properties:
    Handler: bian.handler.handler
    CodeUri: dist/handlers/
    Runtime: nodejs22.x
    Environment:
      Variables:
        ACCOUNTS_TABLE: !Ref AccountsTable
        EVENT_BUS: !Ref EventBus
        BIAN_ACCOUNT_CURRENCY: USD
    Events:
      Initiate: { Type: Api, Properties: { Path: /bian/v14/CurrentAccount/Initiate, Method: POST } }
      Update:   { Type: Api, Properties: { Path: /bian/v14/CurrentAccount/{currentaccountid}/Update, Method: PUT } }
      Control:  { Type: Api, Properties: { Path: /bian/v14/CurrentAccount/{currentaccountid}/Control, Method: PUT } }
      Retrieve: { Type: Api, Properties: { Path: /bian/v14/CurrentAccount/{currentaccountid}/Retrieve, Method: GET } }
```

Aplican las mismas politicas que el REST: autorizador en API Gateway, rate limiting, y permisos
IAM minimos (`dynamodb:GetItem/PutItem/DeleteItem/Query` sobre la tabla y el GSI, `events:PutEvents`).

## Actualizar la fuente

`scripts/bian-fetch.sh <commit>` descarga los dos YAML del commit indicado y regenera
`contracts/bian/SOURCE` con los sha256. Despues correr `pnpm test` (contrato) y revisar el diff.
