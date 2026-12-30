import { readdir, readFile } from 'node:fs/promises';

const packageOf = /^.*node_modules\/(?:@[^/]+\/)?[^/]+/;

export function bundled(metafiles) {
  const inputs = metafiles.flatMap(({ outputs }) => Object.values(outputs)).flatMap((output) => Object.entries(output.inputs));
  const folders = inputs.filter(([, { bytesInOutput }]) => bytesInOutput).map(([file]) => packageOf.exec(file)?.[0]);
  return [...new Set(folders.filter(Boolean))].sort();
}

async function license(folder) {
  const { name, version } = JSON.parse(await readFile(`${folder}/package.json`, 'utf8'));
  const files = (await readdir(folder)).filter((file) => /^(?:licen[cs]e|notice|third.party)/i.test(file)).sort();
  if (!files.some((file) => /^licen[cs]e/i.test(file))) throw new Error(`${name} has no licence file.`);
  const texts = await Promise.all(files.map((file) => readFile(`${folder}/${file}`, 'utf8')));
  return `${name} ${version}\n\n${texts.map((text) => text.trim()).join('\n\n')}`;
}

export const licenses = async (metafiles) => `${(await Promise.all(bundled(metafiles).map(license))).join('\n\n----\n\n')}\n`;
