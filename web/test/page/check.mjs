import { open, sleep, started } from './browser.mjs';

export { sleep };

let failed = 0;

export const ok = (name, passed, detail = '') => {
  if (!passed) failed++;
  console.log(passed ? 'ok  ' : 'FAIL', name, passed ? '' : detail);
};

export async function start(...options) {
  const page = await open(...options);
  const js = page.run;
  const log = async (...kinds) => JSON.parse(await js(`JSON.stringify(demoHost.log.filter((entry)=>${JSON.stringify(kinds)}.includes(entry.kind)))`));
  const until = async (test, ms = 12_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(100))
      try {
        if (typeof test === 'function' ? await test() : await js(`!!(${test})`)) return true;
      } catch {}
    return false;
  };
  return {
    ...page,
    js,
    log,
    until,
    last: async (kind) => (await log(kind)).at(-1) ?? null,
    say: async (text) => {
      await page.click('#input');
      await page.type(text);
      await sleep(60);
      await js(`document.getElementById('send').click()`);
      await sleep(80);
    },
    reload: async () => {
      await page.send('Page.reload');
      await sleep(200);
      await until(`document.readyState==='complete'&&${started}`);
    },
    visit: async (address) => {
      await page.send('Page.navigate', { url: `${await js('location.origin')}/index.html${address}` });
      await until(`location.href.endsWith(${JSON.stringify(address)})&&demoHost.log.some((entry)=>entry.kind==='ready')&&!document.getElementById('input').disabled`);
      await sleep(300);
    },
    finish: async () => {
      const errors = await js('__errors.join()');
      ok('no page errors', !errors, errors);
      page.stop();
      process.exit(failed ? 1 : 0);
    },
  };
}
