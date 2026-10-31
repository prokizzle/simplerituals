import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// goodparts-2tz: a button that holds a text label grows with the text. A fixed `height` clipped
// every pill's label at accessibility text sizes, so a button style takes `minHeight` plus
// vertical padding. Only a square icon button (equal literal width and height) keeps a fixed size;
// its glyph is capped with CHROME_MAX_FONT_SCALE instead.
const COMPONENTS = join(__dirname, '..', 'components');
const BUTTON_STYLE = /^\s*(\w*(?:btn|Btn|cta|Cta|google|Google)\w*)\s*:\s*\{([^}]*)\}/gm;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

function fixedHeightLabelButtons(file: string, text: string): string[] {
  return [...text.matchAll(BUTTON_STYLE)].flatMap((match) => {
    const [, name, body] = match;
    const height = /(?<![A-Za-z])height\s*:\s*([^,\n]+)/.exec(body)?.[1].trim();
    if (height === undefined) return [];
    const width = /(?<![A-Za-z])width\s*:\s*([^,\n]+)/.exec(body)?.[1].trim();
    if (width === height) return [];
    const line = text.slice(0, match.index).split('\n').length;
    return [`${relative(COMPONENTS, file)}:${line} ${name} height: ${height}`];
  });
}

describe('button styles grow with their label', () => {
  it('flags a fixed height on a button that is not a square icon button', () => {
    const source = "  cta: {\n    height: 52,\n    borderRadius: Radius.pill,\n  },\n";
    expect(fixedHeightLabelButtons(join(COMPONENTS, 'X.tsx'), source)).toEqual(['X.tsx:1 cta height: 52']);
  });

  it('allows minHeight and square icon buttons', () => {
    const source = [
      '  beginBtn: { minHeight: 48, paddingVertical: 12 },',
      '  skipBtn: { width: 48, height: 48, borderRadius: Radius.pill },',
      '  glassBtn: { width: HitTarget.min, height: HitTarget.min },',
    ].join('\n');
    expect(fixedHeightLabelButtons(join(COMPONENTS, 'X.tsx'), source)).toEqual([]);
  });

  it('holds across src/components', () => {
    const found = sources(COMPONENTS).flatMap((file) => fixedHeightLabelButtons(file, readFileSync(file, 'utf8')));
    expect(found).toEqual([]);
  });
});
