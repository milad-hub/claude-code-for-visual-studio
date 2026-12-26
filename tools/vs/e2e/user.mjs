import { realInput } from '../../../web/test/page/input.mjs';
import { sleep } from '../chat.mjs';

const keys = { Enter: ['Enter', 13, '\r'], Escape: ['Escape', 27] };

function lookFor(name) {
  const box = (el) => el.getBoundingClientRect();
  const shown = (el) => box(el).width > 0 && box(el).height > 0 && getComputedStyle(el).visibility !== 'hidden';
  const names = (el) => [el.querySelector('.menu-label')?.textContent, el.textContent, el.getAttribute('aria-label'), el.title];
  const usable = 'button, a, input, textarea, [role=option], [role=tab]';
  const found = [...document.querySelectorAll(/^[#.]/.test(name) ? name : usable)].filter((el) => shown(el) && (/^[#.]/.test(name) || names(el).some((text) => text?.trim() === name)));
  if (found.length !== 1) return { problem: `${found.length} of them are visible` };
  const [el] = found;
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { problem: 'it is switched off' };
  const { height, width, x, y } = box(el);
  const place = [x + width / 2, y + height / 2];
  const top = document.elementFromPoint(...place);
  return el.contains(top) ? { place } : { problem: `it is covered by ${top?.outerHTML.slice(0, 80) ?? 'nothing, so it is outside the window'}` };
}

export function createUser(chat) {
  const input = realInput(chat);
  const look = (name) => chat.run(`(${lookFor})(${JSON.stringify(name)})`);

  async function click(name, seconds = 20) {
    let before = {};
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(100)) {
      const now = await look(name);
      if (now.place && `${now.place}` === `${before.place}`) return input.press(...now.place);
      before = now;
    }
    throw new Error(`${name} cannot be clicked: ${before.problem ?? 'it keeps moving'}.`);
  }
  async function sees(text, seconds = 20) {
    if (!(await chat.until(`document.body.innerText.includes(${JSON.stringify(text)})`, seconds))) throw new Error(`"${text}" did not appear.`);
  }
  async function presses(name) {
    const [code, number, text] = keys[name];
    await input.key(name, code, number, 0, text);
  }
  async function asks(text) {
    await click('#input');
    await input.type(text);
    await presses('Enter');
  }
  async function hears(answer, seconds = 30) {
    const last = `[...document.querySelectorAll('.answer')].at(-1)?.textContent.trim()`;
    if (!(await chat.until(`${last}===${JSON.stringify(answer)}`, seconds))) throw new Error(`The answer is not "${answer}" but "${await chat.run(`${last}??''`)}".`);
  }
  return { asks, click, hears, presses, sees };
}
