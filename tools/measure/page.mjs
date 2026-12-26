import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serve } from '../../web/test/page/site.mjs';

const { server, site } = await serve();
process.env.SITE = site;
process.env.PORT = '9551';
const { start, sleep } = await import('../../web/test/page/check.mjs');
const page = await start(900, 900, true, '#slow');
const { js, send } = page;
const print = (name, ms, memory) => console.log(`${name}|${ms.toFixed(1)}|${(memory / 1e6).toFixed(1)}`);

const metrics = async () => {
  await send('HeapProfiler.collectGarbage');
  const { result } = await send('Performance.getMetrics');
  return Object.fromEntries(result.metrics.map(({ name, value }) => [name, value]));
};

async function measure(name, work) {
  const before = await metrics();
  await work();
  const after = await metrics();
  print(name, (after.TaskDuration - before.TaskDuration) * 1000, after.JSHeapUsedSize);
}

const paragraph = 'The **total** is counted once in `OrderTotal.cs` and the tax is added at the end, see [the test](tests/OrderTotalTests.cs#L12). '.repeat(3);
const block = `## Part\n\n${paragraph}\n\n- first item\n- second item\n\n| Case | Total |\n| --- | --- |\n| one | 120.00 |\n\n\`\`\`csharp\nvar total = (price - discount) * (1 + taxRate);\nreturn total;\n\`\`\`\n\n`;

await send('Performance.enable');
const loaded = await js(`(()=>{const [n]=performance.getEntriesByType('navigation');return n.domContentLoadedEventEnd-n.responseEnd})()`);
print('page start', loaded, (await metrics()).JSHeapUsedSize);

const run = `demoHost.log.filter((entry)=>entry.kind==='start').length`;
const records = Array.from({ length: 1000 }, (_, i) => [
  { type: 'user', uuid: `u${i}`, timestamp: '2026-12-26T10:00:00Z', message: { content: `Question ${i}` } },
  { type: 'assistant', uuid: `t${i}`, timestamp: '2026-12-26T10:00:01Z', message: { content: [{ type: 'tool_use', id: `c${i}`, name: 'Bash', input: { command: 'dotnet test', description: 'Run the tests' } }] } },
  { type: 'user', timestamp: '2026-12-26T10:00:02Z', message: { content: [{ type: 'tool_result', tool_use_id: `c${i}`, content: 'Passed test 1\n'.repeat(40) }] } },
  { type: 'assistant', uuid: `a${i}`, timestamp: '2026-12-26T10:00:03Z', message: { content: [{ type: 'text', text: block }] } },
]).flat();
await js(`window.__records=${JSON.stringify(JSON.stringify(records))};0`);

let opened = 0;
const open = async () => {
  await js(`document.getElementById('new').click()`);
  await js(`document.getElementById('history').click()`);
  await sleep(100);
  await js(`document.querySelectorAll('#panel-place .menu-row')[${opened++}].click()`);
  await sleep(100);
  await js(`(()=>{
    const { id } = demoHost.log.findLast((entry)=>entry.kind==='history');
    demoHost.emit({ kind: 'history', id, records: JSON.parse(__records) });
    return new Promise((done) => requestAnimationFrame(() => setTimeout(done, 200)));
  })()`);
  if ((await js(`document.querySelectorAll('.answer').length`)) !== 100) throw new Error('The session was not shown.');
};

const answer = async (parts) => {
  await js(`(async()=>{
    const part = (event) => demoHost.emit({ kind: 'cli', run: ${run}, event: { type: 'stream_event', event } });
    const text = ${JSON.stringify(block)}.repeat(${parts});
    part({ type: 'message_start', message: { id: 'long' } });
    part({ type: 'content_block_start', index: 0, content_block: { type: 'text' } });
    for (let at = 0; at < text.length; at += 60) {
      part({ type: 'content_block_delta', index: 0, delta: { text: text.slice(at, at + 60) } });
      await new Promise((done) => setTimeout(done, 8));
    }
    demoHost.emit({ kind: 'cli', run: ${run}, event: { type: 'assistant', uuid: 'long', message: { id: 'long', content: [{ type: 'text', text }] } } });
    demoHost.emit({ kind: 'cli', run: ${run}, event: { type: 'result', subtype: 'success', terminal_reason: 'completed' } });
  })()`);
  await sleep(200);
  if (!(await js(`[...document.querySelectorAll('.answer h2')].length>=${parts}`))) throw new Error('The answer was not shown.');
};

const work = async () => {
  await page.say('refuse');
  await sleep(300);
  await measure('long answer', () => answer(80));
  await measure('open a long session', open);
  for (let i = 0; i < 3; i++) await open();
  await measure('open it a fifth time', open);
  await measure('new chat after it', () => js(`document.getElementById('new').click()`).then(() => sleep(300)));
  const errors = await js('__errors.join()');
  if (errors) throw new Error(errors);
};

try {
  await work();
} finally {
  page.stop();
  server.close();
  await sleep(500);
  const profile = fileURLToPath(new URL('../../web/tmp/page/edge-9551', import.meta.url));
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
}
