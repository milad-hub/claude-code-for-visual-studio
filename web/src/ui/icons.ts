const paths = {
  plus: '<path d="M8 2.5v11M2.5 8h11"/>',
  branch:
    '<circle cx="4.5" cy="3.5" r="1.7"/><circle cx="4.5" cy="12.5" r="1.7"/><circle cx="11.5" cy="5.5" r="1.7"/>' +
    '<path d="M4.5 5.2v5.6M11.5 7.2c0 2.6-4.5 1.6-6.6 3.9"/>',
  slash: '<rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.6"/><path d="m9.8 5.5-3.6 5"/>',
  clock: '<circle cx="8" cy="8" r="6.3"/><path d="M8 4.5V8l2.3 1.5"/>',
  mic: '<rect x="6" y="1.8" width="4" height="7.7" rx="2"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.2"/>',
  auto: '<circle cx="8" cy="8" r="6.3"/><path d="m5.7 10.6 2.3-5.4 2.3 5.4M6.5 8.9h3"/>',
  hand:
    '<path d="M4.6 8.6V3.9a1.1 1.1 0 0 1 2.2 0V7.3M6.8 3.9V2.8a1.1 1.1 0 0 1 2.2 0V7.3"/>' +
    '<path d="M9 3.5a1.1 1.1 0 0 1 2.2 0V8M11.2 5.6a1.1 1.1 0 0 1 2.2 0v3.9a4.9 4.9 0 0 1-4.9 4.9c-2.2 0-3.5-.9-4.5-2.7L2.3 8.7a1.1 1.1 0 0 1 1.9-1.1l.4.7"/>',
  edit: '<path d="M4.7 4.8 1.8 8l2.9 3.2M11.3 4.8 14.2 8l-2.9 3.2M9.3 3.3 6.7 12.7"/>',
  plan: '<path d="M3.3 2.5h7.2a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 0 1.5 1.5H6.3A1.5 1.5 0 0 1 4.8 12V4a1.5 1.5 0 1 0-3 0v1.5h3M7.2 5.8h2.6M7.2 8.5h2.6"/>',
  send: '<path d="M8 13V3.5M4 7.3l4-4 4 4"/>',
  stop: '<rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor"/>',
  bookmark: '<path d="M5 1.9h6a1.3 1.3 0 0 1 1.3 1.3v10.7L8 11.1l-4.3 2.8V3.2A1.3 1.3 0 0 1 5 1.9Z"/>',
  history: '<path d="M2.8 5.5A5.8 5.8 0 1 1 2.2 8M2.5 2.5v3.2h3.2M8 5v3.2l2.2 1.3"/>',
  copy: '<rect x="2.5" y="2.5" width="8" height="8" rx="1.5"/><path d="M13.5 6v6a1.5 1.5 0 0 1-1.5 1.5H6"/>',
  insert: '<path d="M2 8h6.5M6 5.2 8.8 8 6 10.8M10.5 2.5h3M12 2.5v11M10.5 13.5h3"/>',
  check: '<path d="m2.5 8.8 3.5 3.5 7.6-8.2"/>',
  bottom: '<path d="M8 3v9.5M4 8.7l4 4 4-4"/>',
  up: '<path d="m4 10 4-4 4 4"/>',
  down: '<path d="m4 6 4 4 4-4"/>',
  left: '<path d="m10 4-4 4 4 4"/>',
  right: '<path d="m6 4 4 4-4 4"/>',
  task: '<circle cx="8" cy="8" r="3" fill="currentColor" stroke="none"/><path d="M1.2 8h2M12.8 8h2"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.3v3.7M8 5h.01"/>',
  trash: '<path d="M2.8 4.3h10.4M6.2 4.3V2.7h3.6v1.6M4 4.3l.6 9h6.8l.6-9M6.7 6.8v4M9.3 6.8v4"/>',
  pencil: '<path d="m2.7 13.3.7-3.1 7.3-7.3a1.2 1.2 0 0 1 1.7 0l.7.7a1.2 1.2 0 0 1 0 1.7l-7.3 7.3zM9.6 4l2.4 2.4"/>',
  expand: '<path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9"/>',
  shrink: '<path d="M13.5 6.5h-4v-4M9.5 6.5 14 2M2.5 9.5h4v4M6.5 9.5 2 14"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  external: '<path d="M7 3.5H4A1.5 1.5 0 0 0 2.5 5v7A1.5 1.5 0 0 0 4 13.5h7a1.5 1.5 0 0 0 1.5-1.5V9M9.5 2.5h4v4M13.3 2.7 7.5 8.5"/>',
  rewind: '<path d="M5.5 3 2.5 6l3 3M2.5 6h7a4 4 0 0 1 0 8H6"/>',
  warning: '<path d="M8 2.5 14 13.5H2zM8 6.5v3.2M8 11.6h.01"/>',
  file: '<path d="M9 2H4.5A1 1 0 0 0 3.5 3v10a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V5.5zM9 2v3.5h3.5"/>',
  upload: '<path d="M8 10.5V2.8M4.9 5.9 8 2.8l3.1 3.1M2.7 10.3v1.7a1.5 1.5 0 0 0 1.5 1.5h7.6a1.5 1.5 0 0 0 1.5-1.5v-1.7"/>',
  globe: '<circle cx="8" cy="8" r="5.9"/><path d="M2.1 8h11.8M8 2.1c1.7 1.5 2.5 3.6 2.5 5.9S9.7 12.4 8 13.9C6.3 12.4 5.5 10.3 5.5 8S6.3 3.6 8 2.1Z"/>',
  terminal: '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.8"/><path d="m4.6 6.3 2 1.8-2 1.8M8.4 10.1h3"/>',
  archive: '<path d="M2 3h12v3H2zM3.2 6v7h9.6V6M6.3 8.7h3.4"/>',
  eye: '<path d="M1.5 8S3.9 3.8 8 3.8 14.5 8 14.5 8 12.1 12.2 8 12.2 1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="1.9"/>',
  hidden:
    '<path d="M3.7 4.9C2.3 6.2 1.5 8 1.5 8s2.4 4.2 6.5 4.2c1.1 0 2.1-.3 3-.7"/>' +
    '<path d="M6.2 4c.6-.1 1.2-.2 1.8-.2 4.1 0 6.5 4.2 6.5 4.2s-.6 1.1-1.7 2.2M2.5 2.5l11 11"/>',
  import: '<path d="M8 2.5v7.7M4.9 7.1 8 10.2l3.1-3.1M2.7 10.3v1.7a1.5 1.5 0 0 0 1.5 1.5h7.6a1.5 1.5 0 0 0 1.5-1.5v-1.7"/>',
  refresh: '<path d="M13.2 5.5A5.8 5.8 0 1 0 13.8 8M13.5 2.5v3.2h-3.2"/>',
  clear: '<path d="M2.5 3.5h11M7.5 8h6M7.5 12.5h6M2.5 8l3.5 4.5M6 8l-3.5 4.5"/>',
  lock: '<rect x="3.3" y="7" width="9.4" height="6.5" rx="1.3"/><path d="M5.3 7V5a2.7 2.7 0 0 1 5.4 0v2"/>',
  pin: '<path d="M5.5 2.5h5M6.3 2.5v4.2L4.2 9.2h7.6L9.7 6.7V2.5M8 9.2v4.5"/>',
  filter: '<path d="M2.2 3h11.6L9.5 8.3v4.9l-3-1.6V8.3z"/>',
  opinion: '<path d="M2 3.2h8.3v5.6H6.2L3.8 11V8.8H2zM12.3 6h1.7v5.6h-1.6v2l-2.2-2H7.4v-.9"/>',
  search: '<circle cx="7" cy="7" r="4.4"/><path d="m10.3 10.3 3.2 3.2"/>',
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
