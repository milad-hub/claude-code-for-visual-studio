import { ok, sleep, start } from '../check.mjs';

const p = await start(560, 640, false);
const { js, last, reload, until } = p;
await until(`!document.getElementById('input').disabled`);
const bar = () => js(`(()=>{const el=document.getElementById('fresh');return el.offsetHeight?el.innerText.replace(/\\s+/g,' '):''})()`);
const seen = () => js(`JSON.parse(localStorage.getItem('preferences')??'{}').seenVersion??''`);
const pick = async (label) => {
  await p.click('#commands');
  await sleep(200);
  await js(`[...document.querySelectorAll('.menu-row')].find((el)=>el.textContent.startsWith(${JSON.stringify(label)})).click()`);
  await sleep(300);
};

ok('nothing on the first start', (await bar()) === '');
const version = await seen();
ok('this version is remembered', /^\d+\.\d+\.\d+$/.test(version), version);
await reload();
ok('nothing when the version is known', (await bar()) === '');

await js(`localStorage.setItem('preferences',JSON.stringify({model:'opus',seenVersion:'0.1.0'}))`);
await reload();
ok('an update is told', (await bar()).startsWith(`This extension was updated to ${version}.`), await bar());
ok('only one chat tells it', (await seen()) === version);
await js(`demoHost.emit({kind:'update',current:'2.1.348',newer:'2.1.354'})`);
ok('an update of Claude Code goes first', (await bar()) === '');
await js(`demoHost.emit({kind:'update',current:'2.1.354',newer:null})`);
await p.shot('bar');
await js(`document.querySelector('#fresh .secondary').click()`);
await sleep(200);
ok('the list opens', (await js(`document.querySelector('.dialog h2').innerText`)) === `What's new in ${version}` && (await js(`document.querySelectorAll('.news li').length`)) > 0);
ok('the bar is gone', (await bar()) === '');
await p.shot('list');
await js(`[...document.querySelectorAll('.news a')].at(-1).click()`);
ok('the link opens all changes', /\/CHANGELOG\.md$/.test((await last('openLink'))?.url ?? ''));
await p.key('Escape', 'Escape', 27);

await js(`localStorage.setItem('preferences',JSON.stringify({model:'opus'}))`);
await reload();
ok('told also after a version that did not know this', (await bar()).includes(version));
await js(`document.querySelector('#fresh [aria-label=Dismiss]').click()`);
ok('it can be dismissed', (await bar()) === '');
await pick("What's new");
ok('the menu opens the list too', (await js(`document.querySelectorAll('.news li').length`)) > 0);
await p.key('Escape', 'Escape', 27);

await pick('Report a problem');
const url = new URL((await last('openLink')).url);
const fields = Object.fromEntries(url.searchParams);
ok('the form of the project', `${url.origin}${url.pathname}` === 'https://github.com/milad-hub/claude-code-for-visual-studio/issues/new');
ok('only the versions are filled in', Object.keys(fields).join() === 'template,version,visual-studio,claude' && fields.version === version && fields['visual-studio'] === 'Community 17.14.5', JSON.stringify(fields));
await p.finish();
