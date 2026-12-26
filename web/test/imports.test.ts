import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts')).map((file) => join(root, file));

function importsOf(file: string): string[] {
  const found = readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s+(type\s)?(?:([^;'"]*?)\sfrom\s+)?'(\.[^']+)';/gm);
  return [...found].filter(([, typeOnly, names = '']) => !typeOnly && !(/^\{.*\}$/s.test(names) && names.slice(1, -1).split(',').filter((name) => name.trim()).every((name) => name.trim().startsWith('type ')))).map(([, , , path]) => join(dirname(file), path!));
}

function loopIn(graph: Map<string, string[]>): string[] | null {
  const done = new Set<string>();
  const visit = (file: string, trail: string[]): string[] | null => {
    if (trail.includes(file)) return [...trail.slice(trail.indexOf(file)), file];
    if (done.has(file)) return null;
    for (const next of graph.get(file) ?? []) {
      const loop = visit(next, [...trail, file]);
      if (loop) return loop;
    }
    done.add(file);
    return null;
  };
  for (const file of graph.keys()) {
    const loop = visit(file, []);
    if (loop) return loop;
  }
  return null;
}

test('no files import each other in a loop', () => {
  const graph = new Map(files.map((file) => [file, importsOf(file)]));
  assert.ok([...graph.values()].flat().length > 100);
  for (const path of [...graph.values()].flat()) assert.ok(graph.has(path), `${path} is not a file of the page`);
  assert.equal(loopIn(graph)?.map((file) => relative(root, file)).join(' > ') ?? '', '');
});

test('a loop is found', () => {
  assert.deepEqual(loopIn(new Map([['a', ['b']], ['b', ['c']], ['c', ['b']]])), ['b', 'c', 'b']);
});

test('parts that others build on do not import from the page itself', () => {
  for (const file of files.filter((path) => /^(?:ui|chat|panels|character)[\\/]/.test(relative(root, path)))) for (const path of importsOf(file)) assert.doesNotMatch(relative(root, path), /^app[\\/]/, relative(root, file));
});
