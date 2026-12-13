// Prints coverage/coverage-summary.json (from `pnpm coverage`) as a Markdown table, for CI's
// job summary.
//
//   node scripts/coverage-summary.ts >> "$GITHUB_STEP_SUMMARY"

import { readFileSync } from 'node:fs';

type Figure = { pct: number; covered: number; total: number };
const { total } = JSON.parse(readFileSync(new URL('../coverage/coverage-summary.json', import.meta.url), 'utf8')) as { total: Record<string, Figure> };
const rows = ['lines', 'branches', 'functions'].map((k) => `| ${k} | ${total[k]!.pct}% | ${total[k]!.covered} of ${total[k]!.total} |`);
console.log(['## Coverage of server/', '', 'The page is covered by the browser tests, which this leaves out.', '', '| | Covered | |', '| --- | --- | --- |', ...rows].join('\n'));
