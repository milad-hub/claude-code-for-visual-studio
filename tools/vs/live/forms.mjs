import { join } from 'node:path';
import { check } from '../setup.mjs';

const server = `import { createInterface } from 'node:readline';
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\\n');
const questions = {
  form: { message: 'Which shop is this for?', requestedSchema: { type: 'object', required: ['shop'], properties: { shop: { type: 'string', title: 'Shop' }, count: { type: 'integer', title: 'Employees', default: 3 }, open: { type: 'boolean', title: 'Open on Sunday' } } } },
  link: { mode: 'url', message: 'Please sign in.', url: 'https://example.com/sign-in', elicitationId: 'link-1' },
};
let next = 100;
const waiting = new Map();
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'live-forms', version: '1.0.0' } } });
  else if (m.method === 'tools/list') send({ id: m.id, result: { tools: Object.keys(questions).map((name) => ({ name, description: 'Asks the user with a ' + name, inputSchema: { type: 'object', properties: {} } })) } });
  else if (m.method === 'tools/call') { waiting.set(next, m.id); send({ id: next++, method: 'elicitation/create', params: questions[m.params.name] }); }
  else if (waiting.has(m.id)) send({ id: waiting.get(m.id), result: { content: [{ type: 'text', text: 'ANSWER ' + JSON.stringify(m.result ?? m.error) }] } });
  else if (m.id !== undefined && m.method) send({ id: m.id, result: {} });
});
`;

await check('forms check', { 'server.mjs': server }, async ({ chat, session, ok, place }) => {
  const { run, until } = chat;
  const press = (label) => run(`[...document.querySelectorAll('.card .choice')].find((c)=>c.innerText.includes(${JSON.stringify(label)}))?.click()`);
  const card = () => run(`document.querySelector('.card')?.innerText??''`);
  const change = async (number, message) => {
    await session.post({ ...message, request: number });
    await until(`__live.some((m)=>m.request===${number})`, 40);
    return run(`JSON.stringify(__live.find((m)=>m.request===${number})??null)`);
  };
  const call = async (tool, answer) => {
    await session.send(`Call the tool ${tool} of the MCP server live-forms once, then say done.`);
    await until(`document.querySelector('.card')`, 40);
    if (/Allow/.test(await card())) await press('Yes');
    ok(`${tool}: the card appears`, await until(`/live-forms asks you something/.test(document.querySelector('.card')?.innerText??'')`, 30), await card());
    await answer();
    return (await session.answer()).list;
  };
  const added = await change(9001, { kind: 'addMcp', name: 'live-forms', scope: 'local', transport: 'stdio', target: `node "${join(place, 'server.mjs').replaceAll('\\', '/')}"`, extra: '' });
  try {
    ok('the test server is added', !JSON.parse(added)?.error, added);
    ok('and connected', await until(`__live.some((m)=>m.kind==='cli'&&JSON.stringify(m.event).includes('live-forms')&&/connected/.test(JSON.stringify(m.event)))`, 30));
    const filled = await call('form', async () => {
      await run(`(()=>{const i=document.querySelector('.form-field input');i.value='Corner';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
      await press('Send');
    });
    ok('the server gets the answers', filled.includes('ANSWER {"action":"accept","content":{"shop":"Corner","count":3,"open":false}}'), filled);
    const refused = await call('link', async () => {
      ok('the full address is shown', (await card()).replaceAll('\n', '').includes('https://example.com/sign-in'), await card());
      await press('Decline');
    });
    ok('the server learns about the no', refused.includes('ANSWER {"action":"decline"}'), refused);
  } finally {
    const removed = await change(9002, { kind: 'removeMcp', name: 'live-forms', scope: 'local' });
    ok('the test server is removed', !JSON.parse(removed)?.error, removed);
  }
});
