import os
import tempfile
import unittest
from unittest.mock import patch
from timmy import core

class CoreTests(unittest.TestCase):
    def test_time_and_help(self):
        self.assertIn("It is", core.respond("time", [], "offline"))
        self.assertIn("Commands:", core.respond("help", [], "offline"))

    def test_notes(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(core, "DATA", core.Path(directory)):
            self.assertIn("saved", core.respond("note buy coffee", [], "offline"))
            self.assertIn("buy coffee", core.respond("show notes", [], "offline"))

    def test_offline_unknown(self):
        self.assertIn("Offline commands", core.respond("Explain gravity", [], "offline"))

    def test_no_key(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertIn("OPENAI_API_KEY", core.model_reply("Hello", [], "online"))

    def test_model_failure(self):
        with patch.object(core, "http_json", side_effect=OSError):
            self.assertIn("could not be reached", core.model_reply("Hello", [], "local"))

if __name__ == "__main__":
    unittest.main()
