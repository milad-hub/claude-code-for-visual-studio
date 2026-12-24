import { calm } from './dom.ts';

const rows = [
  '....rr......',
  '...bbbb.....',
  '..bwkbbb....',
  '.yybbbbb....',
  '.yybbbbbb...',
  '..ybbggbbb..',
  '...bbgggbb..',
  '...bbbgggbb.',
  '....bbbbbbbt',
  '.....f.f..tt',
];
const space = 'http://www.w3.org/2000/svg';
const parts: Record<string, string> = { b: 'body', g: 'wing', r: 'crest', y: 'beak', w: 'eye white', k: 'eye', t: 'tail', f: 'foot' };

export function parrot(): SVGSVGElement {
  const svg = document.createElementNS(space, 'svg');
  svg.setAttribute('viewBox', `0 0 ${rows[0]!.length} ${rows.length}`);
  svg.setAttribute('class', 'parrot');
  svg.setAttribute('aria-hidden', 'true');
  const body = document.createElementNS(space, 'g');
  const wing = document.createElementNS(space, 'g');
  body.setAttribute('class', 'parrot-top');
  wing.setAttribute('class', 'parrot-wing');
  rows.forEach((row, y) => [...row].forEach((name, x) => {
    if (!parts[name]) return;
    const pixel = (part: string, top = y, height = 1.02): SVGRectElement => {
      const rect = document.createElementNS(space, 'rect');
      for (const [key, value] of Object.entries({ x, y: top, width: 1.02, height, class: `parrot-${part}` })) rect.setAttribute(key, String(value));
      return rect;
    };
    if (name === 'f') return svg.append(pixel('foot', y - 1, 2));
    if (name === 'g') wing.append(pixel('wing-pixel'));
    body.append(pixel(name === 'g' ? 'body' : parts[name]));
  }));
  body.append(wing);
  svg.append(body);
  return svg;
}

export function perch(place: HTMLElement): void {
  const bird = parrot();
  const flutter = (): void => {
    if (calm() || bird.getAnimations({ subtree: true }).some((a) => a.id === 'flutter')) return;
    const wing = bird.querySelector('.parrot-wing')!;
    bird.querySelector('.parrot-top')!.animate([{ transform: 'none' }, { transform: 'translateY(-3px)' }, { transform: 'translateY(-2px)' }, { transform: 'none' }], { id: 'flutter', duration: 640, easing: 'ease-out' });
    wing.animate([{ transform: 'none' }, { transform: 'scaleY(-.9)' }, { transform: 'none' }], { id: 'flutter', duration: 160, iterations: 4 });
  };
  bird.addEventListener('pointerenter', flutter);
  bird.addEventListener('click', flutter);
  place.replaceChildren(bird);
}
