const paths = {
  plus: '<path d="M8 2.5v11M2.5 8h11"/>',
  slash: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="m9.8 5.5-3.6 5"/>',
  clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.3 1.5"/>',
  mic: '<rect x="6" y="1.8" width="4" height="7.7" rx="2"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.2"/>',
  auto: '<circle cx="8" cy="8" r="6"/><path d="m5.7 10.6 2.3-5.4 2.3 5.4M6.5 8.9h3"/>',
  hand: '<path d="M5 8V4.2a1 1 0 0 1 2 0V7m0-3.800a1 1 0 0 1 2 0V7m0-2.600a1 1 0 0 1 2 0V8.500m0-1.800a1 1 0 0 1 2 0V10a4.200 4.200 0 0 1-4.200 4.200c-2 0-3-.8-3.900-2.400L3 9.200a1 1 0 0 1 1.700-1L5 8.700"/>',
  edit: '<path d="m3 13 .7-3L10.900 2.800a1.200 1.200 0 0 1 1.700 0l.6.6a1.200 1.200 0 0 1 0 1.700L6 12.300 3 13Z"/>',
  plan: '<path d="M5.500 4h8M5.500 8h8M5.500 12h8M2.500 4h.01M2.500 8h.01M2.500 12h.01"/>',
  send: '<path d="M8 13V3.500M4 7.300l4-4 4 4"/>',
  stop: '<rect x="4" y="4" width="8" height="8" rx="1.500" fill="currentColor"/>',
  bookmark: '<path d="M4 2.500h8v11l-4-3-4 3z"/>',
  history: '<path d="M2.800 5.500A5.800 5.800 0 1 1 2.200 8M2.500 2.500v3.200h3.200M8 5v3.200l2.200 1.300"/>',
  copy: '<rect x="2.500" y="2.500" width="8" height="8" rx="1.500"/><path d="M13.500 6v6a1.500 1.500 0 0 1-1.500 1.500H6"/>',
  check: '<path d="m3 8.500 3.300 3.300L13 4.500"/>',
  down: '<path d="m4 6 4 4 4-4"/>',
  right: '<path d="m6 4 4 4-4 4"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  external: '<path d="M7 3.500H4A1.500 1.500 0 0 0 2.500 5v7A1.500 1.500 0 0 0 4 13.500h7a1.500 1.500 0 0 0 1.500-1.500V9M9.500 2.500h4v4M13.300 2.700 7.500 8.500"/>',
  rewind: '<path d="M5.500 3 2.500 6l3 3M2.500 6h7a4 4 0 0 1 0 8H6"/>',
  warning: '<path d="M8 2.500 14 13.500H2zM8 6.500v3.200M8 11.600h.01"/>',
  file: '<path d="M9 2H4.500A1 1 0 0 0 3.500 3v10a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V5.500zM9 2v3.500h3.500"/>',
  attach: '<path d="m13 7.300-5.300 5.300a3.200 3.200 0 0 1-4.500-4.500l5.500-5.500a2.100 2.100 0 0 1 3 3l-5.400 5.400a1 1 0 0 1-1.500-1.500l5-5"/>',
} as const;

export type IconName = keyof typeof paths;

export function icon(name: IconName, size = 16): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  svg.innerHTML = paths[name];
  return svg;
}
