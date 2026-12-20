"""Tests del script apply-bian-profile.py (stdlib unittest; sin dependencias).

Ejecutar: python3 -m unittest discover -s scripts -p 'test_*.py'
Trabajan SIEMPRE sobre una copia temporal de `src/` y `docs/`.
"""
import importlib.util
import shutil
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("apply_bian", ROOT / "scripts" / "apply-bian-profile.py")
apply_bian = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(apply_bian)


class ApplyBianProfileTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="bian-profile-"))
        shutil.copytree(ROOT / "src", self.tmp / "src")
        shutil.copytree(ROOT / "docs", self.tmp / "docs")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def read(self, rel):
        return (self.tmp / rel).read_text(encoding="utf-8")

    def test_segment_and_path_mapping(self):
        self.assertEqual(
            apply_bian.map_path("src/domain/accounts/account/account-id.ts"),
            "src/domain/current-account/current-account-facility/current-account-facility-id.ts",
        )
        self.assertEqual(
            apply_bian.map_path("src/domain/accounts/usecases/account-usecases.test.ts"),
            "src/domain/current-account/usecases/current-account-facility-usecases.test.ts",
        )
        self.assertEqual(apply_bian.map_path("src/domain/shared/errors.ts"), "src/domain/shared/errors.ts")
        self.assertEqual(
            apply_bian.map_path("src/infrastructure/driven-adapters/dynamodb/account-dynamo-repository.ts"),
            "src/infrastructure/driven-adapters/dynamodb/account-dynamo-repository.ts",
        )

    def test_spec_mapping_only_touches_the_domain_context(self):
        self.assertEqual(
            apply_bian.map_spec("@domain/accounts/account/account.js", False),
            "@domain/current-account/current-account-facility/current-account-facility.js",
        )
        self.assertEqual(apply_bian.map_spec("../account/account-id.js", True),
                         "../current-account-facility/current-account-facility-id.js")
        self.assertEqual(apply_bian.map_spec("./account-dynamo-repository.js", False),
                         "./account-dynamo-repository.js")
        self.assertEqual(apply_bian.map_spec("@domain/shared/errors.js", False), "@domain/shared/errors.js")

    def test_token_rename_keeps_bian_contract_property_names(self):
        bian = "src/infrastructure/entry-points/bian/x.ts"
        text = "import { Account } from 'y';\nconst a = { Account: id, AccountStatus: s };\n" \
               "dto.AccountStatus; required(v, 'AccountStatus'); Account.restore(x);\n"
        out = apply_bian.transform_text(bian, text)
        self.assertIn("import { CurrentAccountFacility }", out)
        self.assertIn("{ Account: id, AccountStatus: s }", out)
        self.assertIn("dto.AccountStatus;", out)
        self.assertIn("'AccountStatus'", out)
        self.assertIn("CurrentAccountFacility.restore(x)", out)

    def test_dry_run_lists_changes_and_writes_nothing(self):
        before = self.read("src/domain/accounts/account/account.ts")
        log = apply_bian.apply(self.tmp, keep_rest=False, dry_run=True)
        self.assertTrue(any(line.startswith("MOD  src/domain/accounts/account/account.ts ->") for line in log))
        self.assertTrue(any(line.startswith("DEL  src/infrastructure/entry-points/handlers/api-gateway") for line in log))
        self.assertEqual(before, self.read("src/domain/accounts/account/account.ts"))
        self.assertFalse((self.tmp / apply_bian.MARKER).exists())

    def test_apply_renames_domain_and_is_idempotent(self):
        apply_bian.apply(self.tmp, keep_rest=False, dry_run=False)
        aggregate = self.read("src/domain/current-account/current-account-facility/current-account-facility.ts")
        self.assertIn("export class CurrentAccountFacility extends AggregateRoot", aggregate)
        self.assertIn("CurrentAccountFacilityInitiated", aggregate)
        self.assertFalse((self.tmp / "src/domain/accounts").exists())
        events = self.read("src/domain/current-account/current-account-facility/current-account-facility-events.ts")
        self.assertIn("'ACCOUNT_CREATED'", events)  # contrato de mensajes intacto
        mapper = self.read("src/infrastructure/entry-points/bian/bian-mapper.ts")
        self.assertIn("CurrentAccountNumber: { Account: snapshot.id }", mapper)
        self.assertIn("CurrentAccountFacilitySnapshot", mapper)
        self.assertFalse((self.tmp / "src/infrastructure/entry-points/handlers/api-gateway.handler.ts").exists())
        self.assertIn("Perfil BIAN aplicado", self.read("docs/glosario.md"))
        self.assertTrue((self.tmp / apply_bian.MARKER).exists())
        # segunda corrida: sin cambios
        log = apply_bian.apply(self.tmp, keep_rest=False, dry_run=False)
        self.assertEqual(log, ["perfil BIAN ya aplicado: sin cambios"])

    def test_keep_rest_preserves_the_rest_entry_point(self):
        apply_bian.apply(self.tmp, keep_rest=True, dry_run=False)
        self.assertTrue((self.tmp / "src/infrastructure/entry-points/handlers/api-gateway.handler.ts").exists())

    def test_fails_with_clear_message_when_expected_files_are_missing(self):
        (self.tmp / "src/domain/accounts/account/account.ts").unlink()
        with self.assertRaises(apply_bian.ProfileError) as ctx:
            apply_bian.apply(self.tmp, keep_rest=False, dry_run=True)
        self.assertIn("account.ts", str(ctx.exception))
        self.assertEqual(apply_bian.main(["--target", str(self.tmp), "--check"]), 2)


if __name__ == "__main__":
    unittest.main()
