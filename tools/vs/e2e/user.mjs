import { realInput } from '../../../web/test/page/input.mjs';
import { sleep } from '../chat.mjs';

const keys = { C: ['C', 67, 'C'], Enter: ['Enter', 13, '\r'], Escape: ['Escape', 27], End: ['End', 35], Home: ['Home', 36], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40], Backspace: ['Backspace', 8], Tab: ['Tab', 9], 'Ctrl+=': ['Equal', 187, undefined, 2], 'Ctrl+0': ['Digit0', 48, undefined, 2], 'Ctrl+Shift+T': ['KeyT', 84, undefined, 10] };

function lookFor(name, beside) {
  const box = (el) => el.getBoundingClientRect();
  const shown = (el) => box(el).width > 0 && box(el).height > 0 && getComputedStyle(el).visibility !== 'hidden';
  const names = (el) => [el.querySelector('.menu-label, .option-label, .dialog-label, .popup-row > span, kbd + span')?.textContent, el.textContent, el.getAttribute('aria-label'), el.title];
  const usable = 'button, a, input, label, textarea, [role=option], [role=tab]';
  const rows = '.menu-row, .queued, .bubble-row, .dialog-group, .review-part, .review-file';
  const steps = (el) => {
    let count = 0;
    let row = beside ? el.closest(rows) : null;
    for (; row && !row.textContent.includes(beside); count++) row = row.parentElement.closest(rows);
    return !beside || row ? count : Infinity;
  };
  const named = (el) => /^[#.]/.test(name) || names(el).some((text) => text?.trim() === name);
  const all = [...document.querySelectorAll(/^[#.]/.test(name) ? name : usable)].filter((el) => shown(el) && named(el));
  const nearest = Math.min(...all.map(steps));
  const found = all.filter((el) => nearest < Infinity && steps(el) === nearest);
  if (found.length !== 1) return { problem: `${found.length} of them are visible` };
  const [el] = found;
  if (document.getAnimations().some((animation) => animation instanceof CSSTransition && animation.playState === 'running')) return { problem: 'the page keeps moving' };
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { problem: 'it is switched off' };
  el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  const { height, width, x, y } = box(el);
  const place = [x + width / 2, y + height / 2];
  const top = document.elementFromPoint(...place);
  return el.contains(top) ? { place, asks: !!el.closest('.card') } : { problem: `it is covered by ${top?.outerHTML.slice(0, 80) ?? 'nothing, so it is outside the window'}` };
}

export function createUser(chat, real) {
  const input = realInput(chat);
  const look = (name, beside = '') => chat.run(`(${lookFor})(${JSON.stringify(name)},${JSON.stringify(beside)})`);

  async function click(name, beside, { button = 'left' } = {}) {
    let before = {};
    let read = false;
    for (const end = Date.now() + 20_000; Date.now() < end; await sleep(100)) {
      const now = await look(name, beside);
      if (now.place && `${now.place}` === `${before.place}`) {
        if (read || !now.asks) return input.press(...now.place, button);
        await sleep(500);
        read = true;
      }
      if (now.place) await input.move(...now.place);
      before = now;
    }
    throw new Error(`${name} cannot be clicked: ${before.problem ?? 'it keeps moving'}.`);
  }
  async function finds(expression, what, seconds = real ? 90 : 20) {
    if (!(await chat.until(expression, seconds))) throw new Error(what);
  }
  const sees = (text, seconds) => finds(`document.body.innerText.includes(${JSON.stringify(text)})`, `"${text}" did not appear.`, seconds);
  const written = `document.getElementById('input').value`;
  async function has(text) {
    if (!(await chat.until(`${written}===${JSON.stringify(text)}`, 20))) throw new Error(`The box does not have ${JSON.stringify(text)} but ${JSON.stringify(await chat.run(written))}.`);
  }
  const waits = () => finds(`document.getElementById('send').ariaLabel!=='Stop'`, 'Claude does not stop.');
  async function presses(name) {
    const [code, number, text, modifiers = 0] = keys[name];
    await input.key(name.split('+').at(-1), code, number, modifiers, text);
  }
  async function adds(text) {
    await presses('End');
    await input.type(text);
  }
  const pastes = (text) =>
    chat.run(`(()=>{const clipboardData=new DataTransfer();clipboardData.setData('text/plain',${JSON.stringify(text)});document.getElementById('input').dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}))})()`);
  const opens = (name) => click(name, '', { button: 'right' });
  const opensAt = (place) => input.press(...place, 'right');
  async function selects() {
    const [left, right, y] = await chat.run(`(()=>{const r=new Range();r.selectNodeContents([...document.querySelectorAll('.answer')].at(-1));const b=r.getClientRects()[0];return [b.left+1,b.right-1,b.y+b.height/2]})()`);
    await input.drag([left, y], [right, y]);
    return [left + 5, y];
  }
  const writes = (text) => input.type(text);
  async function commands(name) {
    await click('#commands');
    await click(name);
  }
  async function clears(box = '#input') {
    await click(box);
    await input.key('a', 'KeyA', 65, 2);
    await presses('Backspace');
    if (box === '#input') await has('');
  }
  async function types(text, box = '#input') {
    await click(box);
    await input.type(text);
  }
  async function asks(text, box) {
    await types(text, box);
    await presses('Enter');
  }
  async function hears(answer, seconds = real ? 90 : 30) {
    const last = `[...document.querySelectorAll('.answer')].at(-1)?.textContent.trim()`;
    const [word] = /\w+(?=\W*$)/.exec(answer);
    const said = real ? `document.getElementById('send').ariaLabel!=='Stop'&&/\\b${word}\\b/i.test(${last})` : `${last}===${JSON.stringify(answer)}`;
    if (!(await chat.until(said, seconds))) throw new Error(`The answer is not "${answer}" but "${await chat.run(`${last}??''`)}".`);
  }
  return { adds, asks, clears, click, commands, finds, has, hears, opens, opensAt, pastes, presses, sees, selects, types, waits, writes };
}
