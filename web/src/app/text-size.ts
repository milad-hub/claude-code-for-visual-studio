import { post } from '../host.ts';

const notch = 50;
const steps: Record<string, 1 | 0 | -1> = { Equal: 1, NumpadAdd: 1, Minus: -1, NumpadSubtract: -1, Digit0: 0, Numpad0: 0 };

export function startTextSize(): void {
  let turned = 0;
  document.addEventListener('keydown', (event) => {
    const step = steps[event.code];
    if (step === undefined || !event.ctrlKey || event.altKey) return;
    event.preventDefault();
    post({ kind: 'textSize', step });
  });
  document.addEventListener('wheel', (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    if (turned * event.deltaY < 0) turned = 0;
    turned += event.deltaY;
    if (Math.abs(turned) < notch) return;
    post({ kind: 'textSize', step: turned < 0 ? 1 : -1 });
    turned = 0;
  }, { passive: false });
}
