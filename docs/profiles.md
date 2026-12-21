# Perfiles opcionales

Ambos perfiles son modulos aislados y borrables. El dominio nunca los importa (lo verifica
`pnpm lint:arch`, reglas `iso20022-isolated` y `bian-isolated`).

## Perfil BIAN v14 (Service Domain CurrentAccount)

Archivos:

| Ruta | Contenido |
|---|---|
| `src/infrastructure/entry-points/bian/` | handler Lambda (`bian.handler.ts`), rutas, DTO zod, mapper, mapeo de eventos y tests (incluye `bian-contract.test.ts`) |
| `contracts/bian/` | `CurrentAccount.yaml` (OpenAPI), `asyncapi/CurrentAccount.yaml`, `SOURCE` (commit + sha256) |
| `scripts/apply-bian-profile.py`, `scripts/test_apply_bian_profile.py`, `scripts/bian-fetch.sh` | renombre a nombres BIAN, su test y actualizador de la fuente |
| `docs/bian.md` | mapa operacion / ruta / caso de uso |

Activar:
1. (Opcional) renombrar el dominio a los nombres BIAN sobre una copia:
   `python3 scripts/apply-bian-profile.py --target <copia>` (`--dry-run` para ver cambios,
   `--keep-rest` para conservar el entry point REST).
2. Cablear la Lambda (ver `docs/bian.md`, seccion "Despliegue"): `dist/handlers/bian.handler.mjs`.
3. Definir `BIAN_ACCOUNT_CURRENCY` (ISO 4217, por defecto `USD`).

Borrar: eliminar `src/infrastructure/entry-points/bian/`, `contracts/bian/`, `docs/bian.md`,
los tres scripts de arriba, y los pasos "BIAN profile" de `.github/workflows/ci.yml`. Quitar
`yaml` de `devDependencies` si ya nada lo usa, y la regla `bian-isolated` de `.dependency-cruiser.cjs`.

## Perfil ISO 20022 (camt.053.001.13 por defecto, .08 soportada)

Archivos:

| Ruta | Contenido |
|---|---|
| `src/infrastructure/driven-adapters/iso20022/` | `camt053-mapper.ts` (dominio <-> XML, un solo mapper parametrizado por version), `camt053-version.ts` (version configurable, zod), `balance-statement-gateway.ts` (adapter del puerto) y `camt053.test.ts` (ejemplos, propiedades, XSD, checksum) |
| `src/test-support/xsd-validator.ts` | validacion XSD para tests (`xmllint-wasm`) |
| `src/domain/accounts/balance-statement.ts` | VO `BalanceStatement(Iban, MonetaryAmount, fecha)` |
| `src/domain/accounts/ports/balance-statement-gateway.ts` | puerto de salida `IBalanceStatementGateway` |
| `contracts/iso20022/` | `camt.053.001.13.xsd`, `camt.053.001.08.xsd` (oficiales, versionados), `SOURCE` (origen + sha256) y `README.md` |

Los value objects financieros (`CurrencyCode`, `MonetaryAmount`, `Iban`, `Bic`) viven en el
shared kernel y NO forman parte del perfil.

Activar: instanciar `new Iso20022BalanceStatementGateway(sink)` en `application/composition`
(el `sink` entrega `{ messageId, xml }` a S3/SQS/SFTP) e inyectarlo en el caso de uso que emita
estados.

**Version del mensaje.** Variable de entorno `ISO20022_CAMT053_VERSION`: `13` (por defecto, si esta
ausente) o `08` (clientes CBPR+). Se valida con zod en `loadCamt053Version()`, que el constructor de
`Iso20022BalanceStatementGateway` invoca al componerse (arranque): cualquier otro valor (`""`, `8`,
`v13`, `14`) lanza `Invalid ISO20022_CAMT053_VERSION`. Solo cambia el namespace
(`urn:iso:std:iso:20022:tech:xsd:camt.053.001.<version>`): los campos usados (`GrpHdr/MsgId`,
`GrpHdr/CreDtTm`, `Stmt/Id`, `Stmt/Acct/Id/IBAN`, `Stmt/Bal/Tp/CdOrPrtry/Cd`, `Stmt/Bal/Amt@Ccy`,
`Stmt/Bal/CdtDbtInd`, `Stmt/Bal/Dt/Dt`) son estructuralmente iguales en v08 y v13.
`fromCamt053Xml(xml, version)` es estricto: rechaza el namespace de la otra version.

**Validacion XSD.** Los XSD oficiales estan versionados en `contracts/iso20022/` y su sha256 se
verifica contra `contracts/iso20022/SOURCE` (test de checksum). La validacion de los tests usa
[`xmllint-wasm`](https://www.npmjs.com/package/xmllint-wasm) `5.3.0` (devDependency, exacta;
libxml2 compilado a WebAssembly, licencia MIT, sin dependencias ni binarios nativos, no requiere
`xmllint` en el runner). Alternativas evaluadas: `libxmljs2` (addon nativo, requiere compilacion y
suele fallar en Node nuevos), `xsd-schema-validator` (requiere Java), `xmllint` por `spawn`
(depende del sistema; era la opcion anterior) y no validar XSD (se pierde la garantia contra el
contrato oficial). Los tests XSD corren siempre contra v13 y v08; solo se omiten
(`XSD oficial no presente: ver docs/profiles.md`) si el archivo faltara. Actualizar un XSD: ver
`contracts/iso20022/README.md`.

Borrar: eliminar el directorio del adapter, `balance-statement.ts` (+ test), el puerto
`balance-statement-gateway.ts`, `contracts/iso20022/`, la dependencia `fast-xml-parser`, `xmllint-wasm` (devDependency), `src/test-support/xsd-validator.ts`, los
arbitrarios `ibanArb`/`balanceStatementArb`... de `src/test-support/arbitraries.ts` que ya no se usen
(los de `ibanArb`, `bicArb`, `monetaryAmountArb` los usan los tests del shared kernel) y la regla
`iso20022-isolated`.

Etapa 2 (pendiente): reemplazar el mapper manual por clases generadas desde el XSD (p. ej. con
un generador de tipos TypeScript desde XSD) y ampliar los campos de camt.053 (entradas `Ntry`,
saldos de apertura `OPBD`, etc.).
