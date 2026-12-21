# ADR 0001: DDD tactico en el dominio

- Estado: aceptado
- Fuente normativa: maturity framework (ARQ-O-007, ARQ-O-009..018, NOM-O-008, FIN-O-001..FIN-BP-011)

## Contexto

El dominio era anemico: `Account` era una interfaz plana, los casos de uso armaban el
estado (id, fecha, estado inicial) y nadie publicaba eventos. Se requiere DDD tactico
obligatorio, con perfiles opcionales BIAN v14 e ISO 20022.

## Decision

1. **Un micro = un bounded context**: contexto `accounts`, agregado raiz `Account`.
   Estructura `src/domain/accounts/{account,ports,usecases}` + `src/domain/shared` (shared kernel).
2. **Agregado rico**: constructor privado, fabricas `open` (registra `AccountOpened`) y `restore`
   (sin eventos), sin setters, invariantes dentro del agregado (todo o nada al cambiar).
3. **Value objects** inmutables y autovalidados; los financieros (`CurrencyCode`, `MonetaryAmount`,
   `Iban`, `Bic`) viven en el shared kernel. Las violaciones lanzan `ValidationException` (400,
   codigo `ACC-400-002`).
4. **Eventos de dominio**: los registra el agregado; el caso de uso guarda y DESPUES entrega
   `pullEvents()` al puerto `IEventPublisher`. El `type` conserva los codigos del contrato
   (`ACCOUNT_CREATED|UPDATED|DELETED`); el mapeo evento -> mensaje vive en infraestructura
   (`helpers/event-message.ts`) y mantiene los mismos campos.
5. **Outbox**: el arquetipo no tiene infraestructura de outbox y no se crea una grande. La
   publicacion ocurre siempre despues de guardar con exito, pero guardar y publicar no son
   atomicos: **brecha MSG-BP-005** (si falla la publicacion, el cambio queda guardado y la API
   responde 500). Mitigacion futura: tabla/stream de outbox con DynamoDB Streams.
6. **Repositorio por agregado**: `IAccountRepository` (recibe/devuelve `Account`, ids como `AccountId`).
   Se elimino `existsById` (el borrado carga el agregado para registrar `AccountDeleted`).
7. **Tests de arquitectura** (ARQ-O-017): dependency-cruiser (`pnpm lint:arch`, dependencias) +
   `src/domain/architecture.test.ts` (modelo: VO inmutables, raices sin setters/referencias,
   repositorios, contextos, entidades internas).
8. **Excepcion Flat (ARQ-O-018)**: servicios CRUD simples (< 3 endpoints) pueden usar
   Controller -> Service -> Repository sin DDD tactico; este arquetipo no la usa porque es el
   ejemplo de referencia.
9. **El ejemplo base no usa BIAN**: se usan los nombres del glosario (`Account`). BIAN se activa
   como perfil (opcion A) con `scripts/apply-bian-profile.py`, que renombra a los nombres del
   service domain (`CurrentAccount` / `CurrentAccountFacility`).

## Consecuencias

- Rutas HTTP, payloads y codigos de error del entry point REST no cambian (un id vacio ahora
  responde 400 en vez de 404; ids invalidos de path no llegan a DynamoDB).
- La API publica ahora eventos a EventBridge tras escribir (antes los publishers existian pero
  ningun caso de uso los invocaba): requiere `EVENT_BUS` configurado y permiso `events:PutEvents`.
- Cobertura: los value objects y el agregado ya no se excluyen del gate (`jest.config.mjs`).
