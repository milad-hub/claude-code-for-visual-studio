const paths = {
  plus: '<path d="M8 2.5v11M2.5 8h11"/>',
  slash: '<rect x="2.2" y="2.2" width="11.600" height="11.600" rx="2.600"/><path d="m9.8 5.5-3.6 5"/>',
  clock: '<circle cx="8" cy="8" r="6.300"/><path d="M8 4.5V8l2.3 1.5"/>',
  mic: '<rect x="6" y="1.8" width="4" height="7.7" rx="2"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.2"/>',
  auto: '<circle cx="8" cy="8" r="6.300"/><path d="m5.7 10.6 2.3-5.4 2.3 5.4M6.5 8.9h3"/>',
  hand: '<path d="M4.600 8.600V3.900a1.100 1.100 0 0 1 2.200 0V7.300M6.800 3.900V2.800a1.100 1.100 0 0 1 2.200 0V7.300M9 3.500a1.100 1.100 0 0 1 2.200 0V8M11.200 5.600a1.100 1.100 0 0 1 2.200 0v3.900a4.900 4.900 0 0 1-4.900 4.900c-2.200 0-3.500-.9-4.500-2.700L2.300 8.700a1.100 1.100 0 0 1 1.900-1.100l.4.7"/>',
  edit: '<path d="M4.700 4.800 1.800 8l2.900 3.200M11.300 4.800 14.200 8l-2.900 3.200M9.300 3.300 6.700 12.700"/>',
  plan: '<path d="M3.300 2.500h7.200a1.500 1.500 0 0 1 1.500 1.500v8a1.500 1.500 0 0 0 1.500 1.500H6.300A1.500 1.500 0 0 1 4.800 12V4a1.500 1.500 0 1 0-3 0v1.500h3M7.200 5.800h2.600M7.200 8.500h2.600"/>',
  send: '<path d="M8 13V3.500M4 7.300l4-4 4 4"/>',
  stop: '<rect x="4" y="4" width="8" height="8" rx="1.500" fill="currentColor"/>',
  bookmark: '<path d="M5 1.900h6a1.300 1.300 0 0 1 1.300 1.300v10.700L8 11.100l-4.300 2.800V3.200A1.300 1.300 0 0 1 5 1.900Z"/>',
  history: '<path d="M2.800 5.500A5.800 5.800 0 1 1 2.200 8M2.500 2.500v3.200h3.200M8 5v3.200l2.200 1.300"/>',
  copy: '<rect x="2.500" y="2.500" width="8" height="8" rx="1.500"/><path d="M13.500 6v6a1.500 1.500 0 0 1-1.500 1.500H6"/>',
  check: '<path d="m2.500 8.800 3.500 3.500 7.600-8.200"/>',
  bottom: '<path d="M8 3v9.500M4 8.700l4 4 4-4"/>',
  up: '<path d="m4 10 4-4 4 4"/>',
  down: '<path d="m4 6 4 4 4-4"/>',
  right: '<path d="m6 4 4 4-4 4"/>',
  task: '<circle cx="8" cy="8" r="3" fill="currentColor" stroke="none"/><path d="M1.200 8h2M12.800 8h2"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.300v3.700M8 5h.01"/>',
  trash: '<path d="M2.800 4.300h10.400M6.200 4.300V2.700h3.600v1.600M4 4.300l.6 9h6.800l.6-9M6.700 6.800v4M9.300 6.800v4"/>',
  pencil: '<path d="m2.700 13.300.7-3.100 7.300-7.300a1.200 1.200 0 0 1 1.700 0l.7.7a1.200 1.200 0 0 1 0 1.700l-7.300 7.300zM9.600 4l2.400 2.400"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  external: '<path d="M7 3.500H4A1.500 1.500 0 0 0 2.500 5v7A1.500 1.500 0 0 0 4 13.500h7a1.500 1.500 0 0 0 1.500-1.500V9M9.500 2.500h4v4M13.300 2.700 7.500 8.500"/>',
  rewind: '<path d="M5.500 3 2.500 6l3 3M2.500 6h7a4 4 0 0 1 0 8H6"/>',
  warning: '<path d="M8 2.500 14 13.500H2zM8 6.500v3.200M8 11.600h.01"/>',
  file: '<path d="M9 2H4.500A1 1 0 0 0 3.500 3v10a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V5.500zM9 2v3.500h3.500"/>',
  upload: '<path d="M8 10.500V2.800M4.900 5.900 8 2.800l3.100 3.100M2.700 10.300v1.700a1.500 1.500 0 0 0 1.500 1.500h7.600a1.500 1.500 0 0 0 1.500-1.500v-1.700"/>',
  globe: '<circle cx="8" cy="8" r="5.900"/><path d="M2.100 8h11.800M8 2.100c1.700 1.500 2.500 3.600 2.500 5.900S9.700 12.400 8 13.900C6.300 12.400 5.500 10.300 5.500 8S6.300 3.600 8 2.100Z"/>',
  terminal: '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.8"/><path d="m4.6 6.3 2 1.8-2 1.8M8.4 10.1h3"/>',
  search: '<circle cx="7" cy="7" r="4.400"/><path d="m10.300 10.300 3.200 3.200"/>',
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
