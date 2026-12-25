import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchExtension, setSettings, waitForExtensionMarker, type ExtensionSession } from '../helpers/extension';
import { pixelAt, readPng } from '../helpers/png';

// Manifest non modificato, risposte HTTP locali: nessun account o traffico ChatGPT.
let session: ExtensionSession;
const svg = '<svg width="240" height="120"><rect width="240" height="120" fill="blue"/></svg>';
const assets = 'tests/fixtures/public/assets';
const bar = '[data-cge-inline-bar]';

test.beforeAll(async () => {
  session = await launchExtension({ extensionDir: path.resolve('dist') });
});
test.afterAll(async () => session.close());

async function openChat(html: string, route = '/c/offline'): Promise<Page> {
  const page = await session.context.newPage();
  await page.route('**/*', async (request) => {
    const url = new URL(request.request().url());
    if (url.pathname === '/image.png') {
      await request.fulfill({ contentType: 'image/png', path: `${assets}/chart-image.png` });
    } else if (url.pathname === '/file') {
      await request.fulfill({ contentType: 'image/svg+xml', path: `${assets}/vector-chart.svg` });
    } else if (url.pathname === route) {
      await request.fulfill({
        contentType: 'text/html',
        headers: { 'Content-Security-Policy': "require-trusted-types-for 'script'; trusted-types 'none'" },
        body: `<!doctype html><style>svg,img{display:block;margin-bottom:54px}</style>${html}`,
      });
    } else await request.abort();
  });
  await page.goto(`https://chatgpt.com${route}`);
  await waitForExtensionMarker(page);
  return page;
}

test('barre senza hover: immagine senza alt, SVG, portal e ripristino dopo idratazione', async () => {
  const page = await openChat(`
    <main><article data-message-author-role="assistant">
      <button><img role="presentation" alt="" aria-hidden="true" width="256" height="144" src="/image.png"></button>
      ${svg}
    </article></main>
    <div role="dialog">${svg}</div>
    <section data-turn="user">${svg}<img width="250" src="/image.png"></section>
    <nav>${svg}</nav>`);
  const png = page.locator('[data-cge-inline-action="download-png"]:visible');
  const vector = page.locator('[data-cge-inline-action="download-svg"]:visible');
  await expect(png).toHaveCount(3);
  await expect(vector).toHaveCount(2);
  await expect(page.locator('[data-cge-candidate]')).toHaveCount(3);
  await page.locator('#cge-root').evaluate((host) => host.remove());
  await expect(page.locator('#cge-root')).toHaveCount(1);
  await expect(page.locator(`${bar}[data-placement="below"]:visible`)).toHaveCount(3);
  const [download] = await Promise.all([page.waitForEvent('download'), png.first().click()]);
  const image = await readPng((await download.path())!);
  expect([image.width, image.height]).toEqual([512, 288]);
  const [downloadSvg] = await Promise.all([page.waitForEvent('download'), vector.last().click()]);
  expect(await readFile((await downloadSvg.path())!, 'utf8')).toContain('<rect');
  await page.close();
});

test('immagine senza dimensioni: il caricamento tardivo da solo fa comparire la barra', async () => {
  const page = await openChat('<section data-turn="assistant"></section>', '/');
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/delayed.png', async (request) => {
    await delayed;
    await request.fulfill({ contentType: 'image/png', path: `${assets}/chart-image.png` });
  });
  await page.evaluate(() => {
    const image = new Image();
    image.src = '/delayed.png';
    image.style.width = '320px';
    document.querySelector('section')!.append(image);
  });
  // Lascia terminare la scansione dovuta all'inserimento, prima di dare dimensioni all'immagine.
  await page.waitForTimeout(900);
  await expect(page.locator(bar)).toHaveCount(0);
  release();
  await expect(page.locator(`${bar} [data-cge-inline-action="download-png"]`)).toBeVisible();
  await page.close();
});

test('conversazione condivisa senza composer: SVG da endpoint anche dopo riattivazione', async () => {
  const page = await openChat('<main><img width="360" height="180" src="/file"></main>', '/share/offline');
  const button = page.locator('[data-cge-inline-action="download-svg"]');
  await expect(button).toBeVisible();
  await setSettings(session.serviceWorker, { autoDetect: false });
  await expect(page.locator(bar)).toHaveCount(0);
  await page.locator('img').hover();
  await expect(page.locator('[data-cge-toolbar]')).toBeHidden();
  await page.mouse.move(0, 0);
  await setSettings(session.serviceWorker, { autoDetect: true });
  await expect(button).toBeVisible();
  await page.close();
});

test('anteprime affiancate: controlli distinti e cliccabili per ogni miniatura', async () => {
  const tile = '<svg width="96" height="96"><circle r="24" cx="48" cy="48"/></svg>';
  const page = await openChat(`<article data-turn="assistant" style="display:flex">${tile}${tile}${tile}</article>`, '/');
  const buttons = page.locator('[data-cge-inline-action="download-svg"]');
  await expect(buttons).toHaveCount(3);
  for (const button of await buttons.all()) await button.click({ trial: true });
  await page.close();
});

test('una descrizione di un logo generato e un link inline non nascondono i comandi', async () => {
  const page = await openChat(`
    <article data-turn="assistant">
      <img alt="Generated image: logo for a bakery" width="240" height="135" src="/image.png">
      <a style="overflow:hidden" href="#">${svg}</a>
      <img class="avatar" alt="Avatar" width="96" height="96" src="/image.png">
    </article>`);
  await expect(page.locator(`${bar}:visible`)).toHaveCount(2);
  await expect(page.locator('[data-cge-inline-action="download-svg"]:visible')).toBeVisible();
  await expect(page.locator('.avatar')).not.toHaveAttribute('data-cge-candidate', /.*/);
  await page.close();
});

test('una sola barra per l’intero wrapper ChatGPT con due SVG, titolo e didascalia', async () => {
  const column = (label: string, color: string) => `<div>${label}
      <svg width="340" height="58"><rect width="340" height="58" rx="8" fill="${color}"/></svg></div>`;
  const page = await openChat(`
    <style>svg{margin:12px 0} body{background:#000;color:white;font:16px/24px Arial}</style>
    <article data-turn="assistant"><div data-message-author-role="assistant"><div>
      <p>Testo della risposta prima del grafico</p>
      <div id="panel" style="background:#202020;border:1px solid #444;border-radius:16px;padding:16px;width:736px">
        <div>Anteprima dell'estensione</div>
        <div id="plot" style="padding:12px;border-radius:12px;background:black">
          <div>Embedding contestuale — Transformer</div>
          <div style="display:flex;justify-content:space-between;text-align:center">
            ${column('Banca finanziaria', '#4374bc')}${column('Banca del fiume', '#388563')}
          </div>
          <div style="text-align:center">Significati differenti in base al contesto</div>
        </div>
        <div style="text-align:center"><button>Copia PNG</button><button>Salva PNG</button><button>Salva SVG</button></div>
      </div>
      <p>Testo della risposta dopo il grafico</p>
    </div></div></article>`);
  await expect(page.locator('#panel')).toHaveAttribute('data-cge-candidate', 'html');
  await expect(page.locator('[data-cge-candidate]')).toHaveCount(1);
  await expect(page.locator(bar)).toHaveCount(1);
  const panel = (await page.locator('#panel').boundingBox())!;
  const controls = (await page.locator(bar).boundingBox())!;
  expect(controls.y).toBeGreaterThanOrEqual(panel.y + panel.height);
  await expect(page.locator('[data-cge-inline-action="download-svg"]')).toBeHidden();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-cge-inline-action="download-png"]').click()]);
  const image = await readPng((await download.path())!);
  expect([image.width, image.height]).toEqual([panel.width * 2, panel.height * 2]);
  for (const [index, color] of [[0, [67, 116, 188]], [1, [56, 133, 99]]] as const) {
    const part = (await page.locator('#plot svg').nth(index).boundingBox())!;
    expect(pixelAt(image, 2 * (part.x - panel.x + 30), 2 * (part.y - panel.y + 30)).slice(0, 3)).toEqual(color);
  }
  for (const selector of ['#plot > div:first-child', '#plot > div:last-child']) {
    const box = (await page.locator(selector).boundingBox())!;
    const start = Math.round(box.y - panel.y) * 2 * image.width * 4;
    const text = image.data.subarray(start, start + box.height * 2 * image.width * 4);
    expect(text.some((byte, i) => i % 4 === 0 && byte > 220)).toBe(true);
  }
  await page.locator('#plot').hover();
  await page.locator('[data-cge-scope]').click();
  const [plotDownload] = await Promise.all([page.waitForEvent('download'), page.locator('[data-cge-action="download-png"]').click()]);
  const plotImage = await readPng((await plotDownload.path())!);
  const plot = (await page.locator('#plot').boundingBox())!;
  expect([plotImage.width, plotImage.height]).toEqual([plot.width * 2, plot.height * 2]);
  await page.close();
});

test('due figure indipendenti in una griglia mantengono due barre durante lo streaming', async () => {
  const page = await openChat(`<div data-turn="assistant"><div style="display:flex;background:#ddd">
    <figure><figcaption>Prima</figcaption>${svg}</figure>
    <figure><figcaption>Seconda</figcaption>${svg}</figure>
  </div></div>`);
  await expect(page.locator('figure[data-cge-candidate="html"]')).toHaveCount(2);
  await page.locator('figure').first().evaluate((el) => el.append(el.querySelector('svg')!.cloneNode(true)));
  await expect(page.locator('figure svg')).toHaveCount(3);
  // Il selettore del singolo SVG scompare solo dopo il nuovo scan.
  await page.locator('figure').first().hover();
  await expect(page.locator('[data-cge-toolbar]')).toBeVisible();
  await expect(page.locator('[data-cge-scope]')).toBeHidden();
  await expect(page.locator('figure[data-cge-candidate="html"]')).toHaveCount(2);
  await expect(page.locator(bar)).toHaveCount(2);
  await page.close();
});
