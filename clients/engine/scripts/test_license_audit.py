import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import license_audit  # noqa: E402


class TestClassifyLicense(unittest.TestCase):
    def test_known_license_classifications(self):
        cases = [
            ("GNU AFFERO GENERAL PUBLIC LICENSE Version 3", "AGPL"),
            ("Licensed under AGPL-3.0", "AGPL"),
            ("GNU GENERAL PUBLIC LICENSE Version 3", "GPL"),
            ("GNU LESSER GENERAL PUBLIC LICENSE Version 2.1", "LGPL"),
            ("Mozilla Public License Version 2.0", "MPL"),
            ("Apache License, Version 2.0", "Apache-2.0"),
            ("The MIT License (MIT)", "MIT"),
            ("Permission is hereby granted, free of charge, to any person", "MIT"),
            ("Redistribution and use in source and binary forms, with or without", "BSD"),
            ("Proprietary All Rights Reserved", "UNKNOWN"),
            ("", "UNKNOWN"),
        ]
        for text, expected in cases:
            with self.subTest(expected=expected):
                self.assertEqual(license_audit.classify_license(text), expected)


class TestLicenseAuditMain(unittest.TestCase):
    def test_main_passes_for_permissive_modules(self):
        with tempfile.TemporaryDirectory() as tmp:
            mod_a = os.path.join(tmp, "mod_a")
            mod_b = os.path.join(tmp, "mod_b")
            os.makedirs(mod_a)
            os.makedirs(mod_b)
            with open(os.path.join(mod_a, "LICENSE"), "w", encoding="utf-8") as f:
                f.write("The MIT License\nPermission is hereby granted, free of charge")
            with open(os.path.join(mod_b, "COPYING.txt"), "w", encoding="utf-8") as f:
                f.write("Apache License\nVersion 2.0")

            fake_go_list = (
                "dev.shuriko.vpn/engine/pkg/api /repo/pkg/api\n"
                f"example.com/permissive/a {mod_a}\n"
                f"example.com/permissive/b {mod_b}\n"
            ).encode()

            out_buf = io.StringIO()
            err_buf = io.StringIO()
            with mock.patch("license_audit.subprocess.check_output", return_value=fake_go_list):
                with redirect_stdout(out_buf), redirect_stderr(err_buf):
                    rc = license_audit.main()

            self.assertEqual(rc, 0)
            self.assertIn("PASS: 0 GPL, 0 LGPL, 0 AGPL, 0 MPL across 2 modules.", out_buf.getvalue())
            self.assertEqual(err_buf.getvalue(), "")

    def test_main_fails_on_copyleft_or_unknown_license(self):
        with tempfile.TemporaryDirectory() as tmp:
            mod_gpl = os.path.join(tmp, "mod_gpl")
            mod_unknown = os.path.join(tmp, "mod_unknown")
            os.makedirs(mod_gpl)
            os.makedirs(mod_unknown)
            with open(os.path.join(mod_gpl, "LICENSE"), "w", encoding="utf-8") as f:
                f.write("GNU GENERAL PUBLIC LICENSE\nVersion 3")

            fake_go_list = (
                f"example.com/copyleft/gpl {mod_gpl}\n"
                f"example.com/nolicense/u {mod_unknown}\n"
            ).encode()

            out_buf = io.StringIO()
            err_buf = io.StringIO()
            with mock.patch("license_audit.subprocess.check_output", return_value=fake_go_list):
                with redirect_stdout(out_buf), redirect_stderr(err_buf):
                    rc = license_audit.main()

            self.assertEqual(rc, 1)
            self.assertIn("FAIL: copyleft or unknown licenses detected", err_buf.getvalue())
            self.assertIn("example.com/copyleft/gpl", err_buf.getvalue())
            self.assertIn("example.com/nolicense/u", err_buf.getvalue())

    def test_main_on_repository_engine_modules(self):
        engine_dir = os.path.dirname(SCRIPT_DIR)
        orig_cwd = os.getcwd()
        out_buf = io.StringIO()
        err_buf = io.StringIO()
        try:
            os.chdir(engine_dir)
            with redirect_stdout(out_buf), redirect_stderr(err_buf):
                rc = license_audit.main()
        finally:
            os.chdir(orig_cwd)

        self.assertEqual(rc, 0, msg=f"stderr={err_buf.getvalue()}\nstdout={out_buf.getvalue()}")
        self.assertIn("PASS: 0 GPL, 0 LGPL, 0 AGPL, 0 MPL", out_buf.getvalue())


if __name__ == "__main__":
    unittest.main()
