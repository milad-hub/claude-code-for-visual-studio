import { expect } from '../flow.mjs';

const name = 'shop-forms';

export async function run({ place, step, user }) {
  await step('add a server', async () => {
    await user.commands('MCP servers');
    await user.click('Add server');
    await user.sees('Add MCP server');
    await user.click('Name');
    await user.writes(name);
    await user.presses('Tab');
    await user.presses('C');
    await user.finds(`document.activeElement.selectedOptions?.[0].text==='Command on this computer'`, 'The type did not change.');
    await user.presses('Tab');
    await user.writes('node "my forms.mjs" --shop');
    await user.click('Add server');
    await user.sees('Local (1)');
    const saved = JSON.stringify(place.servers());
    expect(saved === JSON.stringify([[name, { type: 'stdio', command: 'node', args: ['my forms.mjs', '--shop'] }]]), saved);
    await user.presses('Escape');
  });
  await step('answer its form', async () => {
    await user.asks(`Fill in the form of ${name}.`);
    await user.click('Yes');
    await user.sees('Which shop is this for?');
    await user.click('Send');
    await user.finds(`document.querySelector('.form-problem')?.textContent`, 'The empty field was accepted.');
    await user.types('Corner', '.form-field input[required]');
    await user.click('Send');
    await user.hears('The server got {"action":"accept","content":{"shop":"Corner","count":3}}');
  });
  await step('decline its form', async () => {
    await user.asks(`Fill in the form of ${name}.`);
    await user.click('Yes');
    await user.click('Decline');
    await user.hears('The server got {"action":"decline"}');
    await user.waits();
  });
  await step('remove it', async () => {
    await user.commands('MCP servers');
    await user.click('Remove', name);
    expect(place.servers().length === 1, 'It was removed before the second click.');
    await user.click('Remove for good?', name);
    await user.sees(`${name} is removed.`);
    await user.finds(`!document.querySelector('.dialog').innerText.includes('Local (')`, 'The server is still in the list.');
    expect(!place.servers().length, 'The server is still in the settings.');
  });
}
