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
const colours: Record<string, string> = { b: '#3fb6a8', g: '#2b7f9e', r: '#e0605e', y: '#f2c14e', w: '#ffffff', k: '#1c1e26', t: '#2b7f9e', f: '#f2c14e' };

export function parrot(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${rows[0]!.length} ${rows.length}`);
  svg.setAttribute('class', 'parrot');
  svg.setAttribute('aria-hidden', 'true');
  rows.forEach((row, y) => [...row].forEach((name, x) => {
    if (!colours[name]) return;
    const pixel = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [key, value] of Object.entries({ x, y, width: 1.02, height: 1.02, fill: colours[name] })) pixel.setAttribute(key, String(value));
    if (name === 'w' || name === 'k') pixel.setAttribute('class', 'parrot-eye');
    svg.append(pixel);
  }));
  return svg;
}
