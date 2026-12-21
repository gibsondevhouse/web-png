import http from 'node:http';

import { FIXTURE_BACKGROUND_CSS, FIXTURE_CASES, OTHER_FIXTURE_PATH, rowColor } from './markers';

export interface FixtureServer {
  baseUrl: string;
  close(): Promise<void>;
}

function renderRows(contentHeight: number): string {
  let html = '';
  for (let y = 0; y < contentHeight; y += 1) {
    const [r, g, b] = rowColor(y);
    html += `<div class="row" style="background:rgb(${r},${g},${b})"></div>`;
  }
  return html;
}

/** Static synthetic page: one 1-px colored row per CSS pixel, then the solid background color. */
export function buildFixtureHtml(contentHeight: number): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Web PNG fixture ${contentHeight}</title>
    <style>
      html, body { margin: 0; padding: 0; background: ${FIXTURE_BACKGROUND_CSS}; overflow-anchor: none; }
      .row { width: 100%; height: 1px; }
    </style>
  </head>
  <body data-fixture-height="${contentHeight}">${renderRows(contentHeight)}</body>
</html>`;
}

/** Local HTTP server for deterministic fixtures; binds an ephemeral 127.0.0.1 port. */
export async function startFixtureServer(): Promise<FixtureServer> {
  const pages = new Map<string, string>();
  for (const testCase of FIXTURE_CASES) {
    pages.set(testCase.path, buildFixtureHtml(testCase.contentHeight));
  }
  pages.set(OTHER_FIXTURE_PATH, buildFixtureHtml(600));

  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (pathname === '/favicon.ico') {
      response.writeHead(204).end();
      return;
    }
    const html = pages.get(pathname);
    if (html === undefined) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    server.close();
    throw new Error('Fixture server did not bind a TCP port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
