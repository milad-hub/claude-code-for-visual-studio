export function realInput({ run, send }) {
  const move = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  const press = async (x, y, button = 'left') => {
    await move(x - 1, y);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
  };
  const drag = async ([fromX, fromY], [toX, toY], during = () => {}) => {
    const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
    await mouse('mousePressed', fromX, fromY, 1);
    await mouse('mouseMoved', toX, toY, 1);
    const seen = await during();
    await mouse('mouseReleased', toX, toY, 0);
    return seen;
  };
  const at = (selector, index = 0) => run(`(()=>{const r=document.querySelectorAll(${JSON.stringify(selector)})[${index}].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  const key = async (name, code, windowsVirtualKeyCode, modifiers = 0, text) => {
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: name, code, windowsVirtualKeyCode, modifiers, text });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode, modifiers });
  };
  return {
    at,
    drag,
    key,
    move,
    press,
    click: async (selector, index) => press(...(await at(selector, index))),
    hover: async (selector, index) => {
      const [x, y] = await at(selector, index);
      await move(x - 3, y);
      await move(x, y);
    },
    type: (text) => send('Input.insertText', { text }),
  };
}
