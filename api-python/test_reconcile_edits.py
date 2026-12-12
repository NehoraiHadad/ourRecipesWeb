import unittest
from datetime import datetime

from reconcile_edits import is_newer_edit


class EditDetection(unittest.TestCase):
    def test_newer_edit(self):
        self.assertTrue(is_newer_edit(datetime(2026, 1, 2), "2026-01-01T00:00:00Z"))

    def test_same_instant_and_older_edits(self):
        for day in (1, 2):
            self.assertFalse(is_newer_edit(datetime(2026, 1, day), "2026-01-02T02:00:00+02:00"))

    def test_unknown_dates(self):
        self.assertFalse(is_newer_edit(None, "2026-01-01T00:00:00Z"))
        self.assertFalse(is_newer_edit(datetime(2026, 1, 2), None))
        self.assertFalse(is_newer_edit(datetime(2026, 1, 2), "invalid"))
