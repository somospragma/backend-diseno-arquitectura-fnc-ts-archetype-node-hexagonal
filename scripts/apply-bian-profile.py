#!/usr/bin/env python3
"""Aplica el perfil BIAN v14 (opcion A) sobre una COPIA del arquetipo node-serverless.

Renombra el contexto/agregado del DOMINIO a los nombres del Service Domain
(`Accounts` -> `CurrentAccount`, `Account` -> `CurrentAccountFacility`) con un mapa
EXPLICITO de identificadores (no un replace ciego de "Account"), deja el modulo BIAN
como entry point principal y actualiza el glosario.

Uso:
    python3 scripts/apply-bian-profile.py [--target DIR] [--dry-run] [--check] [--keep-rest]

  --target DIR  directorio del arquetipo a transformar (por defecto, el repo del script).
                Usalo sobre una copia: el script modifica archivos en sitio.
  --dry-run     lista los cambios sin escribir nada.
  --check       falla (exit 2) si no encuentra los archivos esperados (precondiciones).
  --keep-rest   conserva el entry point REST simple (por defecto se elimina).

Es idempotente: si el perfil ya fue aplicado (marca `.bian-profile-applied`) no hace
nada. Solo usa la libreria estandar de Python 3.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

MARKER = ".bian-profile-applied"

# Identificadores EXACTOS del dominio y casos de uso (orden: de mas largo a mas corto).
# Nombres de casos de uso segun las operaciones del CR CurrentAccountFacility.
TOKEN_MAP = {
    "CreateAccountInput": "InitiateCurrentAccountFacilityInput",
    "CreateAccountUseCase": "InitiateCurrentAccountFacilityUseCase",
    "GetAccountUseCase": "RetrieveCurrentAccountFacilityUseCase",
    "UpdateAccountUseCase": "UpdateCurrentAccountFacilityUseCase",
    "PatchAccountUseCase": "ControlCurrentAccountFacilityUseCase",
    "DeleteAccountUseCase": "DeleteCurrentAccountFacilityUseCase",
    "SearchAccountsUseCase": "SearchCurrentAccountFacilitiesUseCase",
    "AccountNotFoundException": "CurrentAccountFacilityNotFoundException",
    "AccountSearchCriteria": "CurrentAccountFacilitySearchCriteria",
    "IAccountRepository": "ICurrentAccountFacilityRepository",
    "AccountReplacement": "CurrentAccountFacilityReplacement",
    "OpenAccountProps": "OpenCurrentAccountFacilityProps",
    "AccountSnapshot": "CurrentAccountFacilitySnapshot",
    "AccountOpened": "CurrentAccountFacilityInitiated",
    "AccountUpdated": "CurrentAccountFacilityUpdated",
    "AccountDeleted": "CurrentAccountFacilityDeleted",
    "AccountPatch": "CurrentAccountFacilityPatch",
    "AccountStatus": "CurrentAccountFacilityStatus",
    "parseAccountStatus": "parseCurrentAccountFacilityStatus",
    "ACCOUNT_STATUSES": "CURRENT_ACCOUNT_FACILITY_STATUSES",
    "AccountId": "CurrentAccountFacilityId",
    "Account": "CurrentAccountFacility",
}

DOMAIN_CONTEXT_DIR = "src/domain/accounts"
BIAN_DIR = "src/infrastructure/entry-points/bian"
EXPECTED_FILES = [
    "src/domain/accounts/account/account.ts",
    "src/domain/accounts/usecases/account-usecases.ts",
    "src/infrastructure/entry-points/bian/bian.handler.ts",
    "src/infrastructure/entry-points/bian/bian-mapper.ts",
]
REST_FILES = [
    "src/infrastructure/entry-points/handlers/api-gateway.handler.ts",
    "src/infrastructure/entry-points/handlers/api-gateway.handler.test.ts",
    "src/infrastructure/entry-points/http/account.dto.ts",
]


class ProfileError(Exception):
    """Precondicion incumplida (se reporta con un mensaje claro y exit 2)."""


def _ident_pattern(token: str, protect_keys: bool) -> re.Pattern[str]:
    if protect_keys:
        # En el modulo BIAN los nombres de propiedad del contrato (`AccountStatus:`,
        # `dto.AccountStatus`, 'AccountStatus') NO se renombran; solo los usos del dominio.
        return re.compile(r"(?<![\w'\".])" + re.escape(token) + r"(?![\w'\"]|\s*:)")
    return re.compile(r"(?<!\w)" + re.escape(token) + r"(?!\w)")


_PATTERNS = {
    False: [(_ident_pattern(t, False), r) for t, r in TOKEN_MAP.items()],
    True: [(_ident_pattern(t, True), r) for t, r in TOKEN_MAP.items()],
}


def map_segment(segment: str, is_last: bool) -> str:
    if segment == "accounts":
        return "current-account"
    if segment == "account":
        return "current-account-facility"
    match = re.match(r"^account([-.].*)$", segment)
    if is_last and match:
        return "current-account-facility" + match.group(1)
    return segment


def map_spec(spec: str, in_domain: bool) -> str:
    """Reescribe un especificador de import que apunta al contexto de dominio."""
    if spec.startswith("@domain/accounts/"):
        pass
    elif in_domain and spec.startswith("."):
        pass
    else:
        return spec
    parts = spec.split("/")
    return "/".join(map_segment(p, i == len(parts) - 1) for i, p in enumerate(parts))


_SPEC = re.compile(r"""(['"])((?:@domain/accounts/|\.{1,2}/)[^'"\n]*)\1""")


def transform_text(rel: str, text: str) -> str:
    in_domain = rel.startswith("src/domain/")
    in_bian = rel.startswith(BIAN_DIR + "/")
    out = _SPEC.sub(lambda m: f"{m.group(1)}{map_spec(m.group(2), in_domain)}{m.group(1)}", text)
    for pattern, replacement in _PATTERNS[in_bian]:
        out = pattern.sub(replacement, out)
    return out


def map_path(rel: str) -> str:
    if not rel.startswith(DOMAIN_CONTEXT_DIR + "/"):
        return rel
    parts = rel.split("/")
    return "/".join(map_segment(p, i == len(parts) - 1) for i, p in enumerate(parts))


def plan(root: Path, keep_rest: bool) -> tuple[list[tuple[str, str, str]], list[str]]:
    """Devuelve ([(ruta_origen, ruta_destino, contenido_nuevo)], [rutas_a_borrar])."""
    missing = [f for f in EXPECTED_FILES if not (root / f).is_file()]
    if missing:
        raise ProfileError(
            "No se encontraron archivos esperados (¿ya aplicado, o no es el arquetipo "
            "node-serverless?): " + ", ".join(missing)
        )
    deletions = [] if keep_rest else [f for f in REST_FILES if (root / f).is_file()]
    changes = []
    for path in sorted((root / "src").rglob("*.ts")):
        rel = path.relative_to(root).as_posix()
        if rel in deletions:
            continue
        old = path.read_text(encoding="utf-8")
        new = transform_text(rel, old)
        target = map_path(rel)
        if new != old or target != rel:
            changes.append((rel, target, new))
    return changes, deletions


GLOSSARY_SECTION = """

## Perfil BIAN aplicado (CurrentAccount)

Renombre del dominio (script `scripts/apply-bian-profile.py`, opcion A):

| Base | BIAN |
|---|---|
| contexto `accounts` | Service Domain `CurrentAccount` (`src/domain/current-account/`) |
| agregado `Account` | Control Record `CurrentAccountFacility` |
| `CreateAccountUseCase` | `InitiateCurrentAccountFacilityUseCase` (Initiate) |
| `UpdateAccountUseCase` | `UpdateCurrentAccountFacilityUseCase` (Update) |
| `PatchAccountUseCase` | `ControlCurrentAccountFacilityUseCase` (Control) |
| `GetAccountUseCase` | `RetrieveCurrentAccountFacilityUseCase` (Retrieve) |
| `AccountOpened` / `AccountUpdated` / `AccountDeleted` | `CurrentAccountFacilityInitiated` / `...Updated` / `...Deleted` |

Los codigos de evento publicados (`ACCOUNT_CREATED`, `ACCOUNT_UPDATED`, `ACCOUNT_DELETED`)
no cambian (contrato de mensajes).
"""


def apply(root: Path, keep_rest: bool, dry_run: bool) -> list[str]:
    if (root / MARKER).exists():
        return ["perfil BIAN ya aplicado: sin cambios"]
    changes, deletions = plan(root, keep_rest)
    log = []
    for rel, target, _ in changes:
        log.append(f"MOD  {rel}" + (f" -> {target}" if target != rel else ""))
    for rel in deletions:
        log.append(f"DEL  {rel}")
    log.append(f"MOD  docs/glosario.md (seccion Perfil BIAN aplicado)")
    log.append(f"ADD  {MARKER}")
    if dry_run:
        return log
    for rel, target, new in changes:
        src, dst = root / rel, root / target
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(new, encoding="utf-8")
        if dst != src:
            src.unlink()
    for rel in deletions:
        (root / rel).unlink()
    # directorios vacios que quedaron tras mover
    for directory in sorted((root / "src").rglob("*"), reverse=True):
        if directory.is_dir() and not any(directory.iterdir()):
            directory.rmdir()
    glossary = root / "docs" / "glosario.md"
    if glossary.is_file():
        glossary.write_text(glossary.read_text(encoding="utf-8").rstrip() + GLOSSARY_SECTION, "utf-8")
    (root / MARKER).write_text("perfil BIAN v14 aplicado\n", encoding="utf-8")
    return log


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Aplica el perfil BIAN v14 (renombre del dominio).")
    parser.add_argument("--target", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--keep-rest", action="store_true")
    args = parser.parse_args(argv)
    root = args.target.resolve()
    try:
        if args.check and not (root / MARKER).exists():
            plan(root, args.keep_rest)  # valida precondiciones (lanza ProfileError)
        for line in apply(root, args.keep_rest, args.dry_run):
            print(line)
    except ProfileError as err:
        print(f"ERROR: {err}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
