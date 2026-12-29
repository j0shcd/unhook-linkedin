import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);

// Render the actual popup without a browser or extension storage.
function component(path, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  runInNewContext(outputText, { exports, require: name => imports[name] ?? require(name) });
  return exports;
}

const toggle = component('../components/Toggle.tsx');
function popup(settings = {}, error = null) {
  const { App } = component('../entrypoints/popup/App.tsx', {
    '@/components/Logo': { Logo: () => null },
    '@/components/Toggle': toggle,
    '@/lib/useSettings': {
      useResolvedTheme: () => 'light',
      useSettings: () => ({
        loaded: true, error,
        settings: { enabled: true, blockFeed: true, theme: 'system', ...settings },
      }),
    },
  });
  return renderToStaticMarkup(createElement(App));
}

test('status reflects blocking and preserves pause precedence', () => {
  assert.match(popup({ blockFeed: false, redirectJobs: true }), />Feed visible</);
  assert.match(popup({ enabled: false, blockFeed: false }), />Paused</);
  assert.match(popup(), />On</);
});

test('failed pause does not claim success', () => {
  const html = popup({ enabled: false }, 'save');
  assert.match(html, />Unsaved changes</);
  assert.doesNotMatch(html, />Paused</);
  assert.match(html, /Try again/);
});

test('theme buttons expose the selected preference independently of system appearance', () => {
  for (const theme of ['system', 'light', 'dark']) {
    const html = popup({ theme });
    const buttons = [...html.matchAll(/<button [^>]*aria-pressed="(true|false)"[^>]*>(\w+)<\/button>/g)];
    assert.equal(buttons.length, 3);
    for (const [, pressed, label] of buttons) assert.equal(pressed, String(label.toLowerCase() === theme));
  }
});
