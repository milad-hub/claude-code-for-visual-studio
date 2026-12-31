import { expect } from '../flow.mjs';
import { until } from '../studio.mjs';
import { files as order } from './edit.mjs';

export const files = order;

export async function run({ place, step, studio, user }) {
  const text = '// typed in the code';
  const back = async () => {
    studio.command('View.ClaudeCodeforVisualStudio');
    await user.finds('document.hasFocus()&&document.activeElement.id==="input"', 'The box does not have the focus.');
  };
  const leaves = () => user.finds('!document.hasFocus()', 'The Error List did not take the focus.');
  await step('Ctrl+S in the chat saves the code', async () => {
    studio.typeAbove(place.path('Order.cs'), `${text}\n`);
    await back();
    expect(!place.read('Order.cs').includes(text), 'The code was saved before the shortcut.');
    studio.keys('Ctrl+S');
    await until(() => place.read('Order.cs').includes(text), 'The code is not saved.');
  });
  await step('a shortcut of two parts opens the Error List', async () => {
    studio.keys('Ctrl+\\, Ctrl+E');
    await leaves();
    await user.has('');
  });
  await step('also when the second part is a plain letter', async () => {
    await back();
    studio.keys('Ctrl+\\, E');
    await leaves();
    await user.has('');
  });
  await step('an unknown second part writes nothing, the letter after it does', async () => {
    await back();
    studio.keys('Ctrl+\\, Q, Y');
    await user.has('y');
    await user.clears();
  });
  await step('Ctrl+F searches the chat', async () => {
    studio.keys('Ctrl+F');
    await user.finds('Boolean(document.activeElement.closest("[role=search]"))', 'The search did not open.');
    studio.keys('Escape');
    await user.finds('document.activeElement.id==="input"', 'The search did not close.');
  });
  await step('Ctrl+Enter sends', async () => {
    await user.types('Change Price from 3 to 4 in Order.cs.');
    studio.keys('Ctrl+Enter');
    await user.sees('Make this edit to Order.cs?');
  });
  await step('the Up arrow goes from the box to the card', async () => {
    await user.click('#input');
    studio.keys('Up');
    await user.finds('Boolean(document.activeElement.closest(".card"))', 'The card does not have the focus.');
    studio.keys('1');
    await user.hears('Price is now 4.');
  });
  await step('Ctrl with the wheel makes the text bigger, Ctrl+0 sets it back', async () => {
    studio.turnsWheel(1);
    await user.finds('devicePixelRatio>1', 'The text has the same size.');
    studio.keys('Ctrl+0');
    await user.finds('devicePixelRatio===1', 'The text is still bigger.');
  });
  await step('Alt+K in the code adds the lines to the chat', async () => {
    studio.select(place.path('Order.cs'), 1, 2);
    studio.keys('Alt+K');
    await user.has('[@Order.cs:1] ');
  });
  await step('Ctrl+F in the code searches the code', async () => {
    studio.select(place.path('Order.cs'), 1, 1);
    const before = studio.text();
    studio.keys('Ctrl+F, X');
    expect(studio.text() === before, 'The letter went into the code.');
    await user.finds('!document.querySelector("[role=search]")?.checkVisibility()', 'The search of the chat opened.');
  });
  await step('leaving the chat in between forgets the first part', async () => {
    await back();
    await user.clears();
    studio.keys('Ctrl+\\');
    studio.command('View.SolutionExplorer');
    await back();
    studio.keys('Z');
    await user.has('z');
  });
}
