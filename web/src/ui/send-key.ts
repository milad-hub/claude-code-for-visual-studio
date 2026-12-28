let needsCtrl = false;

export function sendWithCtrl(on: boolean): void {
  needsCtrl = on;
}

export const sends = ({ key, shiftKey, altKey, ctrlKey, isComposing }: KeyboardEvent): boolean =>
  key === 'Enter' && !shiftKey && !altKey && !isComposing && (ctrlKey || !needsCtrl);
