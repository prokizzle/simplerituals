import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { Colors } from './colors';

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMPONENTS_DIR = path.join(SRC_DIR, 'components');
const TYPOGRAPHY_FILE = path.join(SRC_DIR, 'design-tokens', 'typography.ts');
const NORMAL_TEXT_MIN_RATIO = 4.5;
const TEXT_BACKGROUNDS = [Colors.white, Colors.surface, Colors.background] as const;
const NEUTRAL_RGBA_LITERAL =
  /^rgba\(\s*30\s*,\s*30\s*,\s*30\s*,\s*(?:0(?:\.\d+)?|1(?:\.0+)?)\s*\)$/;
const TEXT_COLOR_PROPERTIES = new Set(['color', 'textDecorationColor', 'placeholderTextColor']);

function walkFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walkFiles(absolutePath);
    return absolutePath.endsWith('.ts') || absolutePath.endsWith('.tsx') ? [absolutePath] : [];
  });
}

function hexToRgb(hexColor: string): [number, number, number] {
  const hex = hexColor.replace('#', '');
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

function parseColor(color: string, backgroundHex: string): [number, number, number] {
  if (color.startsWith('#')) return hexToRgb(color);

  const rgba = color.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*(\d*\.?\d+)\)$/);
  if (!rgba) throw new Error(`Unsupported color format: ${color}`);

  const [, red, green, blue, alpha] = rgba;
  const background = hexToRgb(backgroundHex);
  const opacity = Number(alpha);

  return [Number(red), Number(green), Number(blue)].map((channel, index) =>
    Math.round((channel * opacity) + (background[index] * (1 - opacity))),
  ) as [number, number, number];
}

function srgbToLinear(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(rgb: [number, number, number]): number {
  const [red, green, blue] = rgb.map(srgbToLinear);
  return (0.2126 * red) + (0.7152 * green) + (0.0722 * blue);
}

function contrastRatio(color: string, backgroundHex: string): number {
  const foreground = luminance(parseColor(color, backgroundHex));
  const background = luminance(hexToRgb(backgroundHex));
  const lighter = Math.max(foreground, background);
  const darker = Math.min(foreground, background);
  return (lighter + 0.05) / (darker + 0.05);
}

function textColorSources(): string[] {
  return [...walkFiles(COMPONENTS_DIR), TYPOGRAPHY_FILE];
}

function propertyNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return null;
}

function isNeutralRgbaLiteral(
  node: ts.Node,
): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral {
  return (
    (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    && NEUTRAL_RGBA_LITERAL.test(node.text)
  );
}

function findInlineTextColorLiteralsInSource(filePath: string, source: string): string[] {
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const lines = source.split('\n');
  const matches = new Set<string>();

  const recordLiteral = (node: ts.Node): void => {
    if (!isNeutralRgbaLiteral(node)) return;
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    matches.add(
      `${path.relative(SRC_DIR, filePath)}:${line + 1}: ${lines[line]?.trim() ?? ''}`,
    );
  };

  const collectNeutralLiterals = (node: ts.Node): void => {
    recordLiteral(node);
    ts.forEachChild(node, collectNeutralLiterals);
  };

  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node)) {
      const name = propertyNameText(node.name);
      if (name && TEXT_COLOR_PROPERTIES.has(name)) {
        collectNeutralLiterals(node.initializer);
      }
    }

    if (ts.isJsxAttribute(node)) {
      const name = ts.isIdentifier(node.name) ? node.name.text : null;
      if (name && TEXT_COLOR_PROPERTIES.has(name) && node.initializer) {
        collectNeutralLiterals(node.initializer);
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return [...matches];
}

function findInlineTextColorLiterals(): string[] {
  return textColorSources().flatMap((filePath) =>
    findInlineTextColorLiteralsInSource(filePath, readFileSync(filePath, 'utf8')),
  );
}

describe('Colors', () => {
  it('has brand colors', () => {
    expect(Colors.sage).toBe('#4A7A4E');
    expect(Colors.forest).toBe('#1F3320');
    expect(Colors.cream).toBe('#FAF7F2');
  });

  it('has semantic colors', () => {
    expect(Colors.background).toBe('#EFEAE2');
    expect(Colors.surface).toBe('#FAF7F2');
    expect(Colors.textPrimary).toBe('#1A1A1A');
    expect(Colors.accent).toBe('#4A7A4E');
  });

  it('has timeGradients for morning, afternoon, evening', () => {
    const times = ['morning', 'afternoon', 'evening'] as const;
    for (const t of times) {
      expect(Colors.timeGradients[t]).toMatchObject({
        top: expect.any(String),
        mid: expect.any(String),
        bot: expect.any(String),
      });
    }
  });

  it('has tab bar glass colors', () => {
    expect(Colors.tabBarGlass).toBeTruthy();
    expect(Colors.tabBarBorder).toBeTruthy();
  });

  it.each(['textMuted', 'textSecondary', 'textTertiary'] as const)(
    '%s clears the normal-size contrast floor on every text surface',
    (token) => {
      for (const background of TEXT_BACKGROUNDS) {
        expect(contrastRatio(Colors[token], background)).toBeGreaterThanOrEqual(
          NORMAL_TEXT_MIN_RATIO,
        );
      }
    },
  );

  it('does not expose unsafe optional text colors', () => {
    const optionalTextTokens = ['textInkLight', 'error'] as const;

    for (const token of optionalTextTokens) {
      if (!(token in Colors)) continue;
      const color = Colors[token as keyof typeof Colors];

      expect(typeof color).toBe('string');
      for (const background of TEXT_BACKGROUNDS) {
        expect(contrastRatio(color as string, background)).toBeGreaterThanOrEqual(
          NORMAL_TEXT_MIN_RATIO,
        );
      }
    }
  });

  it('keeps component and typography text colors on shared tokens', () => {
    expect(findInlineTextColorLiterals()).toEqual([]);
  });

  it.each([
    `const styles = { color: 'rgba(30,30,30,0.4)' };`,
    `const styles = { color: 'rgba(30, 30, 30, 0.4)' };`,
    `const styles = { color: 'rgba(30,30,30,0)' };`,
    `const field = <TextInput placeholderTextColor="rgba(30, 30, 30, 0.4)" />;`,
    `const styles = { color: active ? Colors.white : 'rgba(30, 30, 30, 0.4)' };`,
    `const styles = { color: active ? 'rgba(30, 30, 30, 0.4)' : Colors.white };`,
    `const styles = {\n  color:\n    active\n      ? Colors.white\n      : 'rgba(30, 30, 30, 0.4)',\n};`,
  ])('catches inline neutral text rgba spellings: %s', (source) => {
    expect(findInlineTextColorLiteralsInSource('/workspace/apps/simplerituals/src/components/Test.tsx', source)).toHaveLength(1);
  });

  it('ignores non-text rgba chrome on the same line', () => {
    expect(
      findInlineTextColorLiteralsInSource(
        '/workspace/apps/simplerituals/src/components/Test.tsx',
        `nameInput: { color: '#1A1A1A', borderBottomColor: 'rgba(30,30,30,0.1)' }`,
      ),
    ).toEqual([]);
  });
});
