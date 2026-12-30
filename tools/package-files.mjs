import { execFileSync } from 'node:child_process';

const expected = `
[Content_Types].xml
Claude.imagemanifest
ClaudeCode.Core.dll
ClaudeCode.Core.pdb
ClaudeCode.VisualStudio.dll
ClaudeCode.VisualStudio.pkgdef
LICENSE.txt
Microsoft.Web.WebView2.Core.dll
Microsoft.Web.WebView2.WinForms.dll
Microsoft.Web.WebView2.Wpf.dll
System.Text.Encodings.Web.dll
catalog.json
extension.vsixmanifest
icons/claude-128.png
licenses/WebView2/LICENSE.txt
licenses/WebView2/NOTICE.txt
licenses/dotnet/LICENSE.TXT
manifest.json
runtimes/win-arm64/native/WebView2Loader.dll
runtimes/win-x64/native/WebView2Loader.dll
runtimes/win-x86/native/WebView2Loader.dll
web/diagrams.js
web/index.html
web/licenses.txt
web/main.js
web/style.css
`.trim().split('\n');

const file = process.argv[2];
if (!file) throw new Error('Give the path of the package.');
const tar = `${process.env.SystemRoot}/System32/tar.exe`;
const files = execFileSync(tar, ['-tf', file], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
const extra = files.filter((name) => !expected.includes(name));
const missing = expected.filter((name) => !files.includes(name));
for (const name of extra) console.log(`not expected: ${name}`);
for (const name of missing) console.log(`missing: ${name}`);
console.log(`${files.length} files in the package`);
process.exit(extra.length || missing.length ? 1 : 0);
