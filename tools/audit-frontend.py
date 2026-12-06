#!/usr/bin/env python3
"""Run Yarn audit with one source-verified, time-bounded applicability review."""
import datetime
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
REVIEW = 'GHSA-c6wh-w8c3-cv3g'
COMMON_SHA256 = 'b867e089ab5d4ab19a83e5b34da3dd7f4018fdf255fcacc681aab87d41dc77e8'


def reviewed(advisory):
    versions = {finding['version'] for finding in advisory.get('findings', [])}
    return (advisory.get('github_advisory_id') == REVIEW
            and advisory.get('module_name') == 'glob'
            and versions == {'7.2.3'}
            and datetime.date.today() <= datetime.date(2027, 1, 7))


def verify_review():
    package = ROOT / 'node_modules/glob'
    if json.loads((package / 'package.json').read_text())['version'] != '7.2.3':
        raise RuntimeError('glob applicability review requires exact version 7.2.3')
    if hashlib.sha256((package / 'common.js').read_bytes()).hexdigest() != COMMON_SHA256:
        raise RuntimeError('glob source changed; applicability must be reviewed again')
    subprocess.run(['node', str(ROOT / 'tools/check-glob-ignore.cjs')], cwd=ROOT, check=True)


def main():
    result = subprocess.run(['yarn', 'audit', '--json'], cwd=ROOT, text=True, capture_output=True)
    advisories = {}
    summary = None
    for line in result.stdout.splitlines():
        event = json.loads(line)
        if event['type'] == 'error':
            raise RuntimeError(str(event['data']))
        if event['type'] == 'auditAdvisory':
            advisory = event['data']['advisory']
            advisories[advisory['github_advisory_id']] = advisory
        if event['type'] == 'auditSummary':
            summary = event['data']
    if summary is None:
        raise RuntimeError('Yarn audit did not return a complete report: ' + result.stderr)
    failures = []
    for identifier, advisory in advisories.items():
        if reviewed(advisory):
            verify_review()
            print(identifier + ': glob 7.2.3 applicability review passed; see docs/CVE-2026-12-07.md (expires 2027-01-07)')
        else:
            failures.append(identifier)
            print(advisory['module_name'] + ': ' + identifier + ' ' + advisory['url'])
    if failures:
        raise SystemExit('Unresolved dependency advisories: ' + ', '.join(failures))
    if result.returncode and not advisories:
        raise RuntimeError('Yarn audit failed without advisory details')
    print('Frontend audit passed; reviewed findings: ' + str(len(advisories)))


if __name__ == '__main__':
    main()
