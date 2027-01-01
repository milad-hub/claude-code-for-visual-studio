import { ok, sleep, start } from '../check.mjs';

const p = await start(520, 700, false);
const { js, until } = p;
const drag = (type, { names = [], data = '', gone = false } = {}) => js(`(() => {
  const dataTransfer = new DataTransfer();
  for (const name of ${JSON.stringify(names)}) dataTransfer.items.add(new File(['x'], name));
  if (${JSON.stringify(data)}) dataTransfer.setData(${JSON.stringify(data)}, 'x');
  const event = new DragEvent(${JSON.stringify(type)}, { dataTransfer, bubbles: true, cancelable: true, relatedTarget: ${gone} ? null : document.body });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
})()`);
const has = (name) => js(`document.getElementById('composer').classList.contains('${name}')`);
const shown = () => js(`getComputedStyle(document.querySelector('.drop-hint')).display!=='none'`);
const value = () => js(`document.getElementById('input').value`);
const drops = () => js(`demoHost.log.filter((x)=>x.kind==='drop').length`);

await until(`!document.getElementById('input').disabled`);
ok('no hint before', !(await shown()));
await drag('dragenter', { names: ['Order.cs'] });
ok('a file over the chat shows the hint', await shown());
await sleep(700);
await p.shot('over');
await drag('dragleave');
ok('inside the chat it stays', await shown());
await drag('dragleave', { gone: true });
ok('outside it goes', !(await shown()));

await drag('dragover', { names: ['Order.cs', 'Cart.cs'] });
ok('the page does not open the file', await drag('drop', { names: ['Order.cs', 'Cart.cs'] }));
ok('the sheets fall', await has('dropped'));
await sleep(220);
await p.shot('fall');
ok('the files become links', await until(`document.getElementById('input').value==='[@Order.cs] [@Cart.cs] '`), await value());
ok('the message box has the focus', await js(`document.activeElement.id==='input'`));
ok('the animation ends', await until(`!document.querySelector('#composer.dropped')`, 2000));

await drag('dragover', { data: 'text/html' });
ok('items of Visual Studio show the hint', await shown());
await drag('drop', { data: 'text/html' });
ok('the host is asked for them', await until(`/OrderTotal\\.cs/.test(document.getElementById('input').value)`), await value());

const before = await drops();
await drag('dragstart', { data: 'text/plain' });
await drag('dragover', { data: 'text/plain' });
ok('text of the chat itself shows no hint', !(await shown()));
await drag('drop', { data: 'text/plain' });
ok('and is not taken', (await drops()) === before);
await drag('dragend');

await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await drag('dragover', { names: ['Order.cs'] });
ok('reduced motion still shows the hint', await shown());
await p.shot('calm');
await drag('drop', { names: ['Order.cs'] });
ok('without falling sheets', !(await has('dropped')));

await p.finish();
