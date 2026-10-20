import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// SIM-197: components take corner radii and shadows from the design tokens, never inline. A literal
// here is how the 18 radii and per-component shadow recipes crept in. A value is a literal when it
// is a number, a string or an inline object; a token, or a circle derived from one
// (`borderRadius: HitTarget.min / 2`), is not.
const COMPONENTS = join(__dirname, '..', 'components');
const STYLE_PROP = /\b(border(?:Top|Bottom)?(?:Left|Right)?Radius|shadow(?:Color|Offset|Opacity|Radius)|elevation)\s*:\s*([^,}\n]+)/g;
const LITERAL = /^(-?\.?\d|['"`{])/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('component styles use the radius and elevation tokens', () => {
  it('has no inline borderRadius, shadow or elevation literal', () => {
    const literals = sources(COMPONENTS).flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return [...text.matchAll(STYLE_PROP)]
        .map((match) => ({ prop: match[1], value: match[2].trim(), line: text.slice(0, match.index).split('\n').length }))
        .filter(({ value }) => LITERAL.test(value))
        .map(({ prop, value, line }) => `${relative(COMPONENTS, file)}:${line} ${prop}: ${value}`);
    });
    expect(literals).toEqual([]);
  });
});
