import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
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

function contrast(a, b) {
  const [dark, bright] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (bright + 0.05) / (dark + 0.05);
}

// Matches the `tone` class: 12% of the text colour over the surface.
const tint = (color, surface) => color.match(/../g).map((byte, index) =>
  Math.round(parseInt(byte, 16) * 0.12 + parseInt(surface.match(/../g)[index], 16) * 0.88).toString(16).padStart(2, '0')).join('');

const light = hexColors(':root');
const dark = new Map([...light, ...hexColors('[data-theme="dark"]')]);

const toned = ['music', 'outdoor', 'sports', 'social', 'food', 'arts', 'wellness', 'tech', 'family', 'other',
  'text-error', 'text-success', 'text-warning'];

test('components take text and panel colours from the theme', () => {
  const fixed = /\bbg-white(?!\/)(?<!hover:bg-white)|\b(?:bg|text|border|ring)-(?:red|blue|green|yellow|amber|orange|slate|gray|zinc)-\d+|["'`]#[\da-f]{3,6}["'`]/i;
  for (const file of globSync('src/{app,components/features,components/layout}/**/*.tsx')) {
    if (/icon(-art)?\.tsx$/.test(file)) continue; // favicons have no theme
    assert.doesNotMatch(readFileSync(file, 'utf8'), fixed, file + ' uses a colour that ignores dark mode');
    assert.doesNotMatch(readFileSync(file, 'utf8'), /color \+ ["'][\da-f]{2}["']/i, file + ' adds transparency to a theme variable; use the tone class');
  }
});

for (const [theme, colors] of [['light', light], ['dark', dark]]) {
  test(theme + ' links, buttons and category colours meet 4.5:1', () => {
    const pairs = [['primary-button-text', 'primary'], ['primary-button-text', 'primary-dark'], ['primary', 'primary-light'],
      ['text-primary', 'primary-light'], ['on-sun', 'sun']];
    for (const surface of ['surface', 'bg', 'bg-alt', 'bg-hover']) pairs.push(['primary', surface]);
    for (const [text, background] of pairs) {
      const ratio = contrast(colors.get(text), colors.get(background));
      assert.ok(ratio >= 4.5, `${text} on ${background} has contrast ${ratio.toFixed(2)}:1`);
    }
    for (const name of toned) for (const surface of ['surface', 'bg', 'bg-alt']) {
      const ratio = contrast(colors.get(name), tint(colors.get(name), colors.get(surface)));
      assert.ok(ratio >= 4.5, `${name} on its tint over ${surface} has contrast ${ratio.toFixed(2)}:1`);
    }
  });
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
