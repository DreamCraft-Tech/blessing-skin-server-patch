import datetime
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('audit', Path(__file__).resolve().parents[1] / 'audit-frontend.py')
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class AuditReviewTest(unittest.TestCase):
    def finding(self):
        return {'github_advisory_id': 'GHSA-c6wh-w8c3-cv3g', 'module_name': 'glob', 'findings': [{'version': '7.2.3'}]}

    def test_review_is_exact_and_expires(self):
        with patch.object(audit.datetime, 'date', wraps=datetime.date) as date:
            date.today.return_value = datetime.date(2026, 12, 7)
            self.assertTrue(audit.reviewed(self.finding()))
            for key, value in [('github_advisory_id', 'GHSA-unknown'), ('module_name', 'another'), ('findings', [{'version': '14.0.4'}])]:
                finding = self.finding(); finding[key] = value
                self.assertFalse(audit.reviewed(finding))
            date.today.return_value = datetime.date(2027, 1, 8)
            self.assertFalse(audit.reviewed(self.finding()))

    def test_other_advisories_still_fail_the_audit(self):
        import json
        from types import SimpleNamespace
        advisory = {'github_advisory_id': 'GHSA-other', 'module_name': 'other', 'url': 'https://example.test/advisory', 'findings': [{'version': '1.0.0'}]}
        result = SimpleNamespace(returncode=8, stderr='', stdout='\n'.join(json.dumps(event) for event in [{'type': 'auditAdvisory', 'data': {'advisory': advisory}}, {'type': 'auditSummary', 'data': {}}]))
        with patch.object(audit.subprocess, 'run', return_value=result), self.assertRaises(SystemExit):
            audit.main()

    def test_incomplete_network_report_still_fails(self):
        from types import SimpleNamespace
        result = SimpleNamespace(returncode=1, stderr='network unavailable', stdout='')
        with patch.object(audit.subprocess, 'run', return_value=result), self.assertRaises(RuntimeError):
            audit.main()

    def test_failed_source_review_is_not_ignored(self):
        import json
        from types import SimpleNamespace
        result = SimpleNamespace(returncode=4, stderr='', stdout='\n'.join(json.dumps(event) for event in [{'type': 'auditAdvisory', 'data': {'advisory': self.finding()}}, {'type': 'auditSummary', 'data': {}}]))
        with patch.object(audit.subprocess, 'run', return_value=result), patch.object(audit, 'reviewed', return_value=True), patch.object(audit, 'verify_review', side_effect=RuntimeError('source mismatch')), self.assertRaises(RuntimeError):
            audit.main()
