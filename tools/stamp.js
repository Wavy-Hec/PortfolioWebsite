// Writes the lists of modules in index.html's head and gives every file named in the page a version
// made from its contents (?v=1a2b3c4d), so that browsers fetch what changed and keep the rest. Run
// it after changing a file:
//
//   node tools/stamp.js
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const SITE = new URL('../', import.meta.url);
const SOLIDS_FIRST = 'media/solids-first.bin';
const SOLIDS = 'media/solids.bin';
// what the scripts ask for by name, with import.meta.resolve()
const FETCHED = [SOLIDS_FIRST, SOLIDS, 'css/game.css'];

const read = file => readFileSync(new URL(file, SITE));

function versioned(file) {
  const hash = createHash('sha256').update(read(file)).digest('hex');
  return `${file}?v=${hash.slice(0, 8)}`;
}

// a module and everything it imports, but not what it loads later with import()
function modulesOf(file, found = new Set()) {
  if (found.has(file)) return found;
  found.add(file);
  const imports = read(file)
    .toString()
    .matchAll(/^(?:import|export) [^'"()]*'(\..+?)'/gm);
  for (const [, name] of imports) modulesOf(posix.join(posix.dirname(file), name), found);
  return found;
}

const preload = file => `<link rel="modulepreload" href="${versioned(file)}">\n`;

const modules = readdirSync(new URL('js/', SITE), { recursive: true })
  .filter(file => file.endsWith('.js'))
  .map(file => `js/${file}`);
const importMap = JSON.stringify(
  {
    imports: Object.fromEntries(
      [...modules, ...FETCHED].sort().map(file => [`./${file}`, `./${versioned(file)}`]),
    ),
  },
  null,
  2,
).replace(/^/gm, '    ');

const [main, ...withMain] = modulesOf('js/main.js');
// what main.js loads for the art
const art = new Set(
  ['stage', 'entries', 'startup'].flatMap(name => [...modulesOf(`js/art/${name}.js`)]),
);
const artFiles = [...art]
  .filter(file => !withMain.includes(file))
  .sort()
  .map(file => '    ' + preload(file))
  .join('');

const page = new URL('index.html', SITE);
const html = readFileSync(page, 'utf8')
  .replace(/(<script type="importmap">\n)[^<]*?( *<\/script>)/, `$1${importMap}\n$2`)
  .replace(
    /(<template id="art-files">\n)[^]*?( *<\/template>)/,
    `$1    <link rel="preload" as="fetch" href="${versioned(SOLIDS_FIRST)}" crossorigin>
${artFiles}    <link rel="preload" as="fetch" href="${versioned(SOLIDS)}" fetchpriority="low" crossorigin>\n$2`,
  )
  .replace(
    /(?: *<link rel="modulepreload"[^>]*>\n)*( *)<script type="module"[^>]*>/,
    (_, indent) =>
      withMain.map(file => indent + preload(file)).join('') +
      `${indent}<script type="module" src="${versioned(main)}">`,
  )
  .replace(
    /(["(]|https:\/\/[\w.-]+\/PortfolioWebsite\/)([\w./-]+)\?v=\w*/g,
    (_, before, file) => before + versioned(file),
  );
writeFileSync(page, html);
