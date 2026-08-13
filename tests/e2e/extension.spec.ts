import { expect, test, chromium, type BrowserContext } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';

const mockChat = `<!doctype html>
<html><head><meta charset="utf-8"><title>Winnow E2E chat</title></head>
<body><main><h1>Local deterministic chat</h1><section id="chat" data-testid="chatroom-messages"></section></main></body></html>`;

let server: Server;
let origin: string;

test.beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === '/' || request.url === '/favicon.ico') {
      response.writeHead(200, { 'content-type': request.url === '/' ? 'text/html' : 'image/x-icon' });
      response.end(request.url === '/' ? mockChat : '');
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Mock server did not bind a TCP port');
  // Chromium resolves this supported-site subdomain to the loopback server below.
  origin = `http://local.kick.com:${address.port}`;
});

test.afterAll(async () => {
  if (server) await new Promise<void>((resolveClose, reject) =>
    server.close((error) => error ? reject(error) : resolveClose()));
});

async function addMessages(context: BrowserContext, texts: string[]): Promise<void> {
  const page = context.pages().find((candidate) => candidate.url().startsWith(origin));
  if (!page) throw new Error('Mock chat page is not open');
  await page.evaluate((messages) => {
    const chat = document.querySelector('#chat')!;
    const nodes = messages.map((text) => {
      const item = document.createElement('div');
      item.dataset.testid = 'chat-entry';
      const author = document.createElement('b');
      author.dataset.testid = 'chat-entry-username';
      author.textContent = 'synthetic-user';
      const body = document.createElement('span');
      body.textContent = text;
      item.append(author, body);
      return item;
    });
    chat.append(...nodes);
  }, texts);
}

test('loads the exact Chrome Load unpacked directory and filters a deterministic local chat offline', async ({}, testInfo) => {
  const extensionPath = process.env.WINNOW_EXTENSION_PATH
    ? resolve(process.env.WINNOW_EXTENSION_PATH)
    : resolve(process.cwd(), 'dist');
  const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'), {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--host-resolver-rules=MAP local.kick.com 127.0.0.1,EXCLUDE localhost'
    ]
  });

  try {
    let worker = context.serviceWorkers()[0];
    if (!worker) worker = await context.waitForEvent('serviceworker');
    expect(worker.url()).toMatch(/^chrome-extension:\/\/[^/]+\/background\/service-worker\.js$/);
    // Wait for the first-install handler to finish writing defaults before emulating popup changes.
    await expect.poll(() => worker.evaluate(async () =>
      (await chrome.storage.sync.get('sensitivity')).sensitivity
    )).toBe('medium');

    const outbound = new Set<string>();
    context.on('request', (request) => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) outbound.add(request.url());
    });

    const page = context.pages()[0] ?? await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(`${origin}/`);
    await addMessages(context, ['ordinary hello']);
    await worker.evaluate(async (enabledOrigin) => {
      const stored = await chrome.storage.sync.get();
      await chrome.storage.sync.set({
        ...stored,
        enabledOrigins: { ...(stored.enabledOrigins as Record<string, boolean> | undefined), [enabledOrigin]: true },
        filters: {
          flood: false, duplicate: false, links: false,
          emotesCaps: false, wordlist: true, ml: false
        }
      });
    }, origin);

    await expect.poll(async () => worker.evaluate(async () => ({
      registration: (await chrome.scripting.getRegisteredContentScripts())
        .find((item) => item.id === 'winnow-content'),
      enabledOrigins: (await chrome.storage.sync.get('enabledOrigins')).enabledOrigins,
      filters: (await chrome.storage.sync.get('filters')).filters,
      tabs: (await chrome.tabs.query({})).map((tab) => ({ id: tab.id, url: tab.url }))
    }))).toMatchObject({
      registration: expect.objectContaining({
        id: 'winnow-content',
        matches: ['http://local.kick.com/*'],
        allFrames: true
      }),
      enabledOrigins: { [origin]: true },
      filters: expect.objectContaining({ wordlist: true }),
      tabs: expect.arrayContaining([expect.objectContaining({ url: `${origin}/` })])
    });

    // Presence of the hidden badge proves that dynamic injection and settings load completed.
    await expect(page.getByTitle('Show all filtered messages')).toHaveCount(1);
    expect(await page.evaluate(() => ({
      href: location.href,
      origin: location.origin,
      host: location.hostname,
      entries: [...document.querySelectorAll('[data-testid="chat-entry"]')].map((node) => node.textContent)
    }))).toMatchObject({
      origin,
      host: 'local.kick.com',
      entries: ['synthetic-userordinary hello']
    });
    await addMessages(context, ['kys', 'another ordinary message']);
    expect(await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab.id === undefined) return [];
      return chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => ({
          initialized: (window as Window & { __winnowInitialized?: boolean }).__winnowInitialized,
          origin: location.origin,
          badge: document.querySelector('[title="Show all filtered messages"]')?.textContent,
          settings: await chrome.storage.sync.get()
        })
      });
    })).toEqual([expect.objectContaining({ result: expect.objectContaining({
      initialized: true,
      origin,
      badge: expect.any(String),
      settings: expect.objectContaining({ filters: expect.objectContaining({ wordlist: true }) })
    }) })]);
    await expect(page.getByTitle('Show all filtered messages')).toContainText('1 currently hidden');
    expect(pageErrors).toEqual([]);
    const hidden = page.locator('[data-testid="chat-entry"]', { hasText: 'kys' });
    await expect(hidden).toHaveCSS('display', 'none');
    await expect(page.locator('[data-winnow-placeholder]')).toHaveCount(1);

    await page.locator('[data-winnow-placeholder] button').click();
    await expect(hidden).not.toHaveCSS('display', 'none');
    await expect(page.locator('[data-winnow-placeholder]')).toHaveCount(0);

    await worker.evaluate(async () => {
      const { filters } = await chrome.storage.sync.get('filters');
      await chrome.storage.sync.set({ filters: { ...filters, wordlist: false } });
    });
    await page.locator('[data-testid="chat-entry"]', { hasText: 'kys' }).locator('span').evaluate((node) => {
      node.textContent = 'k y s';
    });
    await page.waitForTimeout(250);
    await expect(page.locator('[data-winnow-placeholder]')).toHaveCount(0);

    await worker.evaluate(async () => {
      const { filters } = await chrome.storage.sync.get('filters');
      await chrome.storage.sync.set({ filters: { ...filters, wordlist: true } });
    });
    await page.locator('[data-testid="chat-entry"]', { hasText: 'k y s' }).locator('span').evaluate((node) => {
      node.textContent = 'kys';
    });
    await expect(page.locator('[data-winnow-placeholder]')).toHaveCount(1);

    await page.evaluate(() => {
      const replacement = document.createElement('section');
      replacement.id = 'chat';
      replacement.dataset.testid = 'chatroom-messages';
      document.querySelector('#chat')!.replaceWith(replacement);
    });
    await page.waitForTimeout(1250);
    await addMessages(context, ['kys']);
    await expect(page.locator('[data-winnow-placeholder]')).toHaveCount(1);

    // Exercise the real bundled learned model through the shared background
    // service, with deterministic filters disabled to prove ML made the choice.
    await page.evaluate(() => document.querySelector('#chat')!.replaceChildren());
    await worker.evaluate(async () => {
      const { filters } = await chrome.storage.sync.get('filters');
      await chrome.storage.sync.set({
        filters: {
          ...filters,
          flood:false,
          duplicate:false,
          links:false,
          emotesCaps:false,
          wordlist:false,
          ml:true
        }
      });
    });
    await page.waitForTimeout(250);
    await addMessages(context, ['you are a worthless embarrassment']);
    const mlHidden = page.locator('[data-testid="chat-entry"]', { hasText:'worthless embarrassment' });
    await expect(mlHidden).toHaveCSS('display', 'none');
    await expect(page.locator('[data-winnow-placeholder]')).toContainText('targeted harassment');
    const extensionId = new URL(worker.url()).host;
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.locator('#ml-status')).toContainText('English model is running locally');
    await popup.close();
    expect([...outbound], 'Winnow must not make outbound HTTP(S) requests').toEqual([]);
  } finally {
    await context.close();
  }
});
