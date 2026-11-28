import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from import_naruto_package import to_vault


class NarutoInventoryImportTest(unittest.TestCase):
    def test_converts_legacy_quantities_to_boolean_ownership_and_keeps_source_archive(self):
        package = {
            "cards": [
                {"card_id": "kayou-naruto:NREA02:R001", "set_id": "NREA02", "card_number": "R001", "rarity": "R", "owned_quantity": 2, "incoming_quantity": 0},
                {"card_id": "kayou-naruto:NREA02:R002", "set_id": "NREA02", "card_number": "R002", "rarity": "R", "owned_quantity": 0, "incoming_quantity": 3},
                {"card_id": "kayou-naruto:NREA03:SR001", "set_id": "NREA03", "card_number": "SR001", "rarity": "SR", "owned_quantity": 0, "incoming_quantity": 0},
            ]
        }

        vault = to_vault(package)

        self.assertEqual(vault["schemaVersion"], 8)
        self.assertEqual(vault["catalog"]["series"][0]["category"], "cards")
        self.assertTrue(all(item["tracked"] for item in vault["catalog"]["sets"]))
        self.assertNotIn("acquisitions", vault["catalog"])
        by_card = {item["cardId"]: item for item in vault["catalog"]["ownership"]}
        self.assertTrue(by_card["kayou-naruto:NREA02:R001"]["owned"])
        self.assertFalse(by_card["kayou-naruto:NREA02:R002"]["owned"])
        self.assertFalse(by_card["kayou-naruto:NREA03:SR001"]["owned"])
        self.assertTrue(all(set(item) <= {"cardId", "owned", "updatedAt"} for item in by_card.values()))

        archive = vault["ownershipMigrationBackups"][0]
        self.assertEqual(archive["sourceSchemaVersion"], 1)
        self.assertEqual(archive["ownershipRecords"][0]["personal"], 2)
        self.assertEqual(archive["ownershipRecords"][1]["incoming"], 3)
        self.assertEqual(archive["acquisitionRecords"][0]["quantity"], 3)


if __name__ == "__main__":
    unittest.main()
