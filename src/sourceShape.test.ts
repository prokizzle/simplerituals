import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Decision 019's structural rules. ESLint enforced them until GOO-821. Biome has no
// one-component-per-file rule, and its file-length rule counts comment lines, which
// would push people to delete the comments 019 protects. So they are scanned here,
// with the same semantics ESLint had.

const SRC = join(__dirname);
const MAX_CODE_LINES = 200;

const EXEMPT = /\.test\.tsx?$|\/__tests__\/|(^|\/)types\.ts$|\.types\.ts$/;

// Exempt from the line limit only, as the ESLint max-lines override was: a copy of GoodParts'
// Sentry scrubber held identical below its header by a parity test (SIM-237), so it cannot be
// split to fit without forking it.
const LINE_LIMIT_EXEMPT = new Set(['observability/sentryScrub.ts']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Lines that are neither blank nor comment-only, like ESLint max-lines with both skips. */
function countCodeLines(source: string): number {
  let inBlock = false;
  let count = 0;
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (inBlock) {
      if (line.includes('*/')) inBlock = false;
      continue;
    }
    if (line === '' || line.startsWith('//')) continue;
    if (line.startsWith('/*')) {
      if (!line.includes('*/')) inBlock = true;
      continue;
    }
    count += 1;
  }
  return count;
}

const COMPONENT_DECLARATION = [
  /^(?:export\s+)?(?:default\s+)?function\s+([A-Z]\w*)\s*[(<]/,
  /^(?:export\s+)?const\s+([A-Z]\w*)\s*(?::[^=]+)?=\s*(?:\(|<|async\s*\(|(?:async\s+)?[A-Za-z_$][\w$]*\s*=>|function\b|(?:React\.)?(?:memo|forwardRef)\b)/,
];

/** Top-level PascalCase functions and function consts: the components a file defines. */
function componentNames(source: string): string[] {
  return source.split('\n').flatMap((line) => {
    for (const pattern of COMPONENT_DECLARATION) {
      const match = pattern.exec(line);
      if (match) return [match[1]];
    }
    return [];
  });
}

const TYPEOF_UNDEFINED = /typeof\s+[\w$.?[\]'"]+\s*[!=]==?\s*['"]undefined['"]/;

const files = sourceFiles(SRC)
  .map((path) => ({ path, rel: relative(SRC, path) }))
  .filter(({ rel }) => !EXEMPT.test(`/${rel}`));

describe('source shape (decision 019)', () => {
  it(`keeps every source file within ${MAX_CODE_LINES} lines of code`, () => {
    const over = files
      .filter(({ rel }) => !LINE_LIMIT_EXEMPT.has(rel.split('\\').join('/')))
      .map(({ path, rel }) => ({ rel, lines: countCodeLines(readFileSync(path, 'utf8')) }))
      .filter(({ lines }) => lines > MAX_CODE_LINES);
    expect(over).toEqual([]);
  });

  it('defines at most one component per .tsx file', () => {
    const multi = files
      .filter(({ rel }) => rel.endsWith('.tsx'))
      .map(({ path, rel }) => ({ rel, components: componentNames(readFileSync(path, 'utf8')) }))
      .filter(({ components }) => components.length > 1);
    expect(multi).toEqual([]);
  });

  it("compares with undefined directly instead of typeof x === 'undefined'", () => {
    const hits = files.filter(({ path }) => TYPEOF_UNDEFINED.test(readFileSync(path, 'utf8')));
    expect(hits.map(({ rel }) => rel)).toEqual([]);
  });
});

describe('source shape scanners', () => {
  it('counts code lines the way ESLint max-lines did', () => {
    const source = ['// note', '', 'const a = 1;', '/* block', ' * still */', 'const b = 2; // tail', '/** one */'].join('\n');
    expect(countCodeLines(source)).toBe(2);
  });

  it('finds function, arrow, memo and forwardRef components at top level only', () => {
    const source = [
      'export function One() {',
      '  function Inner() {}',
      '}',
      'const Two = () => null;',
      'export const Three = React.memo(() => null);',
      'const Four = forwardRef(() => null);',
      'const Six = props => null;',
      'export const Seven = async props => null;',
      'export default function Five<T>() {}',
      'const STYLES = StyleSheet.create({});',
      'const Colors = { a: 1 };',
      'function helper() {}',
    ].join('\n');
    expect(componentNames(source)).toEqual(['One', 'Two', 'Three', 'Four', 'Six', 'Seven', 'Five']);
  });

  it("flags typeof comparisons against 'undefined'", () => {
    expect(TYPEOF_UNDEFINED.test("if (typeof window === 'undefined') {}")).toBe(true);
    expect(TYPEOF_UNDEFINED.test('if (typeof x !== "undefined") {}')).toBe(true);
    expect(TYPEOF_UNDEFINED.test("if (typeof x === 'string') {}")).toBe(false);
  });
});
