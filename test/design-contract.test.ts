import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');
const GLOBALS_CSS = path.join(ROOT, 'src', 'app', 'globals.css');

type Hsl = readonly [number, number, number];

interface ThemeTokens {
  light: Map<string, Hsl>;
  dark: Map<string, Hsl>;
}

function blockFor(css: string, selector: RegExp): string {
  const match = selector.exec(css);
  if (match === null) throw new Error(`missing CSS block: ${selector}`);
  const open = css.indexOf('{', match.index);
  if (open === -1) throw new Error(`missing opening brace for ${selector}`);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, index);
    }
  }
  throw new Error(`unbalanced CSS block: ${selector}`);
}

function readTokens(css: string, selector: RegExp): Map<string, Hsl> {
  const tokens = new Map<string, Hsl>();
  for (const match of blockFor(css, selector).matchAll(
    /--([a-z0-9-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*;/giu,
  )) {
    tokens.set(match[1], [Number(match[2]), Number(match[3]), Number(match[4])]);
  }
  return tokens;
}

function readThemes(): ThemeTokens {
  const css = readFileSync(GLOBALS_CSS, 'utf8');
  return {
    light: readTokens(css, /^\s*:root\s*\{/mu),
    dark: readTokens(css, /^\s*\[data-theme='dark'\]\s*\{/mu),
  };
}

function channel(offset: number, hue: number, saturation: number, lightness: number): number {
  const k = (offset + hue / 30) % 12;
  const a = (saturation / 100) * Math.min(lightness, 1 - lightness);
  return lightness - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
}

function luminances(theme: Map<string, Hsl>, token: string): readonly [number, number, number] {
  const value = theme.get(token);
  if (value === undefined) throw new Error(`missing CSS token --${token}`);
  const [hue, saturation, lightness] = value;
  return [
    channel(0, hue, saturation, lightness / 100),
    channel(8, hue, saturation, lightness / 100),
    channel(4, hue, saturation, lightness / 100),
  ];
}

function relativeLuminance(theme: Map<string, Hsl>, token: string): number {
  const [red, green, blue] = luminances(theme, token);
  const linear = (component: number): number =>
    component <= 0.03928 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

function contrast(theme: Map<string, Hsl>, foreground: string, background: string): number {
  const first = relativeLuminance(theme, foreground);
  const second = relativeLuminance(theme, background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Every gradient call with its balanced body, so base colors next to a gradient are ignored. */
function gradientCalls(css: string): Array<[string, string]> {
  const calls: Array<[string, string]> = [];
  const opener = /\b((?:repeating-)?(?:linear|radial|conic)-gradient)\(/giu;
  let match: RegExpExecArray | null;
  while ((match = opener.exec(css)) !== null) {
    let depth = 0;
    let index = match.index + match[0].length - 1;
    for (; index < css.length; index += 1) {
      if (css[index] === '(') depth += 1;
      if (css[index] === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    calls.push([match[1], css.slice(match.index, index + 1)]);
  }
  return calls;
}

const CORE_PAIRS: ReadonlyArray<readonly [string, string, string]> = [
  ['body text', 'foreground', 'background'],
  ['small muted text', 'muted-foreground', 'card'],
  ['primary button text', 'primary-foreground', 'primary'],
];

const ALLOWED_GRADIENT_VARIABLES = new Set([
  '--border',
  '--primary-foreground',
  '--style-line',
]);

describe('design tokens', () => {
  const themes = readThemes();

  it.each([
    ['light', themes.light],
    ['dark', themes.dark],
  ] as const)('%s theme keeps the documented AA contrast pairs', (name, theme) => {
    for (const [label, foreground, background] of CORE_PAIRS) {
      const ratio = contrast(theme, foreground, background);
      expect(
        ratio,
        `${name}: ${label} (--${foreground} on --${background}) is ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('decorative gradient invariant', () => {
  const css = readFileSync(GLOBALS_CSS, 'utf8');
  const calls = gradientCalls(css);

  it('contains no conic gradients', () => {
    expect(calls.filter(([name]) => name.includes('conic'))).toEqual([]);
  });

  it('uses radial gradients only for the dot-screen motif', () => {
    const radials = calls.filter(([name]) => name === 'radial-gradient');
    expect(radials).toHaveLength(1);
    expect(radials[0][1]).toMatch(
      /^radial-gradient\(hsl\(var\(--border\) \/ [\d.]+\) [\d.]+px, transparent [\d.]+px\)$/u,
    );
  });

  it('keeps every gradient achromatic or structural', () => {
    expect(calls.length).toBeGreaterThan(0);

    for (const [name, raw] of calls) {
      for (const match of raw.matchAll(/hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/giu)) {
        expect(Number(match[2]), `colored gradient stop in ${name}: ${raw}`).toBe(0);
      }
      for (const match of raw.matchAll(/var\((--[a-z0-9-]+)\)/giu)) {
        expect(
          ALLOWED_GRADIENT_VARIABLES.has(match[1]),
          `brand-colored gradient reference ${match[1]} in ${name}: ${raw}`,
        ).toBe(true);
      }
    }
  });

  it('does not paint text with a gradient', () => {
    expect(css).not.toMatch(/background-clip:\s*text/iu);
    expect(css).not.toMatch(/-webkit-background-clip:\s*text/iu);
    expect(css).not.toMatch(/-webkit-text-fill-color:\s*transparent/iu);
  });
});
