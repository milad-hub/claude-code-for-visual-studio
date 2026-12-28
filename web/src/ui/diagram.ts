import { h } from './dom.ts';
import { whenSeen } from './highlight.ts';
import { icon } from './icons.ts';
import { thumbnail } from './picture.ts';

export interface Drawing { source: string; size: { width: number; height: number } }

declare global {
  interface Window { drawDiagram?: (text: string) => Promise<Drawing> }
}

const longest = 20_000;
const stillGrowing = 250;
const drawings = new Map<string, Drawing>();
let library: Promise<void> | undefined;

const loadLibrary = (): Promise<void> =>
  (library ??= new Promise((resolve, reject) => {
    const script = h('script');
    script.src = 'diagrams.js';
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('The diagram library did not load')));
    document.head.append(script);
  }));

async function drawingOf(text: string): Promise<Drawing> {
  await loadLibrary();
  const drawing = await window.drawDiagram!(text);
  if (drawings.size > 100) drawings.clear();
  drawings.set(text, drawing);
  return drawing;
}

function show(frame: HTMLElement, drawing: Drawing): void {
  const flip = (): void => {
    const drawn = frame.classList.toggle('drawn');
    const label = drawn ? 'Show code' : 'Show diagram';
    button.ariaLabel = label;
    button.dataset.tip = label;
    button.replaceChildren(icon(drawn ? 'edit' : 'eye'));
  };
  const button = h('button', { class: 'ghost show-code', click: flip });
  frame.append(h('div', { class: 'diagram' }, thumbnail({ ...drawing, title: 'Diagram' })), button);
  flip();
}

export function drawDiagram(frame: HTMLElement, text: string): void {
  if (text.length > longest) return;
  const known = drawings.get(text);
  if (known) return show(frame, known);
  whenSeen(frame, () => {
    setTimeout(() => {
      if (!frame.isConnected) return;
      drawingOf(text).then(
        (drawing) => {
          show(frame, drawing);
          document.dispatchEvent(new Event('grow'));
        },
        () => undefined,
      );
    }, stillGrowing);
  });
}
