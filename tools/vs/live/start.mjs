import { connect, openChat } from '../chat.mjs';

await openChat();
const chat = await connect();
await chat.until(`!document.getElementById('input').disabled||!!document.querySelector('.setup')`, 20);
console.log(await chat.run(`JSON.stringify({title:document.getElementById('title').textContent,ready:!document.getElementById('input').disabled,needsTrust:!!document.querySelector('.setup'),turns:document.querySelectorAll('.turn').length})`));
chat.close();
