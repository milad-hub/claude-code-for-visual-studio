import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './site.mjs';

const { site, server } = await serve();
process.env.SITE = site;
const { sleep, start } = await import('./check.mjs');
const [width, height] = [760, 700];
const page = await start(width, height, false);
await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
const take = async (name) => {
  await sleep(900);
  const { result } = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(fileURLToPath(new URL(`../../../docs/pictures/${name}.png`, import.meta.url)), Buffer.from(result.data, 'base64'));
};
const row = (label) => `[...document.querySelectorAll('.menu-row')].find((one)=>one.innerText.includes(${JSON.stringify(label)}))`;
const done = () => page.until(`document.getElementById('send').ariaLabel!=='Stop'`);

await page.until(`!document.getElementById('input').disabled`);
await page.say('The total of an order with a discount is wrong. Find out why and fix it.');
await page.until(`document.querySelector('.card .choice')`);
await take('approve');
await page.js(`document.querySelector('.card .choice').click()`);
await done();
await take('answer');
await page.type('/consult');
for (const label of ['Consult settings', 'Codex', 'Use this AI']) {
  await page.until(`(${row(label)})?.click()??${row(label)}`);
  await sleep(500);
}
await page.key('Escape', 'Escape', 27);
await page.js(`(()=>{const input=document.getElementById('input');input.value='';input.dispatchEvent(new Event('input'))})()`);
await page.say('/consult review');
await page.until(`/Answered in/.test(document.querySelector('.consult-time')?.innerText)`);
await take('consult');
server.close();
await page.finish();
