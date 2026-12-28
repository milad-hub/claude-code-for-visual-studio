import classes from '@mermaid-js/diagram-class';
import entities from '@mermaid-js/diagram-er';
import flowchart from '@mermaid-js/diagram-flowchart';
import gantt from '@mermaid-js/diagram-gantt';
import gitGraph from '@mermaid-js/diagram-gitgraph';
import mindmap from '@mermaid-js/diagram-mindmap';
import pie from '@mermaid-js/diagram-pie';
import sequence from '@mermaid-js/diagram-sequence';
import states from '@mermaid-js/diagram-state';
import { initialize, registerPlugins, render } from '@mermaid-js/mermaid-base';
import type { Drawing } from '../ui/diagram.ts';

initialize({ theme: 'auto', securityLevel: 'strict', fontFamily: 'Segoe UI, sans-serif' });
const ready = registerPlugins([classes, entities, flowchart, gantt, gitGraph, mindmap, pie, sequence, states]);

const sized = (svg: string, width: number, height: number): string =>
  svg.replace(/^<svg\b[^>]*>/, (root) =>
    root.replaceAll(/ (?:width|height)="[^"]*"/g, '').replace('<svg', `<svg width="${Math.ceil(width)}" height="${Math.ceil(height)}"`),
  );

window.drawDiagram = async (text): Promise<Drawing> => {
  await ready;
  const { svg, width, height } = await render('diagram', text);
  return { source: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized(svg, width, height))}`, size: { width, height } };
};
