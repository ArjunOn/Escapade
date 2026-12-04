import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');

function hexColors(selector) {
  const declarations = css.split(selector + ' {')[1]?.split('}')[0] ?? '';
  return new Map([...declarations.matchAll(/--color-([\w-]+):\s*#([\da-f]{6});/gi)]
    .map(([, name, hex]) => [name, hex]));
}

function luminance(hex) {
  const [red, green, blue] = hex.match(/../g).map(byte => {
    const channel = Number.parseInt(byte, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const light = hexColors(':root');
const dark = new Map([...light, ...hexColors('[data-theme="dark"]')]);

for (const [theme, colors] of [['light', light], ['dark', dark]]) {
  test(theme + ' neutral and status text meets 4.5:1 contrast across shared surfaces', () => {
    for (const text of ['text-primary', 'text-secondary', 'text-muted', 'text-error', 'text-success']) {
      for (const background of ['surface', 'bg', 'bg-alt', 'bg-hover']) {
        const foregroundLight = luminance(colors.get(text));
        const backgroundLight = luminance(colors.get(background));
        const ratio = (Math.max(foregroundLight, backgroundLight) + 0.05) /
          (Math.min(foregroundLight, backgroundLight) + 0.05);
        assert.ok(ratio >= 4.5, `${text} on ${background} has contrast ${ratio.toFixed(2)}:1`);
      }
    }
  });
  test(theme + ' secondary control outline meets 3:1 contrast against its surfaces', () => {
    const outline = luminance(colors.get('control-border'));
    for (const surface of ['surface', 'bg', 'bg-alt', 'bg-hover']) {
      const background = luminance(colors.get(surface));
      const ratio = (Math.max(outline, background) + 0.05) / (Math.min(outline, background) + 0.05);
      assert.ok(ratio >= 3, `control border on ${surface} has contrast ${ratio.toFixed(2)}:1`);
    }
  });
}
