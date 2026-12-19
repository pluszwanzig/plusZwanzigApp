// Generates assets/licenses/licenses.json for the "Licenses and data sources" screen.
// Usage: npm run licenses:build   (requires node_modules and Android dependencies built once)
//
// npm:    only packages that actually end up in the release bundle (from its source map), with their license text.
// Maven:  runtime dependencies of the release app (Gradle), license from the POM file.
// Plus:   natively bundled libraries, language pack, fonts and data that no POM describes.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(new URL(import.meta.url).pathname), '..');
const OUT = join(ROOT, 'assets/licenses/licenses.json');

interface Entry {
  name: string;
  version: string;
  license: string;
  /** The package's own license text (with copyright); otherwise the standard text from `texts` applies. */
  text?: string;
  url?: string;
}

// ---------- npm ----------

function bundledPackages(): Map<string, string> {
  const dir = mkdtempSync(join(tmpdir(), 'licenses-'));
  try {
    execFileSync('npx', ['expo', 'export', '--platform', 'android', '--source-maps', '--output-dir', dir], {
      cwd: ROOT,
      stdio: 'ignore',
    });
    const maps = findFiles(dir, (f) => f.endsWith('.map'));
    const pkgs = new Map<string, string>(); // name → folder
    for (const m of maps) {
      const { sources } = JSON.parse(readFileSync(m, 'utf8')) as { sources: string[] };
      for (const s of sources) {
        const i = s.lastIndexOf('node_modules/');
        if (i < 0) continue;
        const parts = s.slice(i + 'node_modules/'.length).split('/');
        const name = parts[0]!.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]!;
        const pkgDir = join(ROOT, s.slice(0, i), 'node_modules', name);
        pkgs.set(name, existsSync(pkgDir) ? pkgDir : join(ROOT, 'node_modules', name));
      }
    }
    return pkgs;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Packages whose native code is linked into the app (Expo autolinking). They are built from source, so no
 * Maven entry covers them, and some have no JavaScript in the bundle (e.g. expo-font, expo-system-ui).
 */
function nativePackages(): Map<string, string> {
  const out = execFileSync('npx', ['expo-modules-autolinking', 'resolve', '-p', 'android', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const { modules } = JSON.parse(out) as {
    modules: { packageName: string; projects: { sourceDir: string }[] }[];
  };
  return new Map(
    modules
      .filter((m) => m.projects.length > 0)
      .map((m) => [m.packageName, m.projects[0]!.sourceDir.replace(/\/android$/, '')]),
  );
}

function npmEntry(dir: string): Entry {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name: string;
    version: string;
    license?: string;
    homepage?: string;
    author?: string | { name: string };
  };
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying)/i.test(f));
  let text = files.map((f) => readFileSync(join(dir, f), 'utf8').trim()).join('\n\n');
  // Without their own license file: packages from the React Native monorepo share its text; otherwise MIT with the author.
  if (!text && pkg.name.startsWith('@react-native/')) {
    text = readFileSync(join(ROOT, 'node_modules/react-native/LICENSE'), 'utf8').trim();
  } else if (!text && pkg.license === 'MIT' && pkg.author) {
    const author = typeof pkg.author === 'string' ? pkg.author.replace(/\s*<.*>/, '') : pkg.author.name;
    text = MIT_TEMPLATE.replace('{holder}', author);
  }
  return {
    name: pkg.name,
    version: pkg.version,
    license: pkg.license ?? 'see text',
    ...(text ? { text } : {}),
    ...(pkg.homepage ? { url: pkg.homepage } : {}),
  };
}

const MIT_TEMPLATE = `MIT License

Copyright (c) {holder}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

// ---------- Maven ----------

function mavenCoordinates(): string[] {
  const out = execFileSync(
    './gradlew',
    ['-q', ':app:dependencies', '--configuration', 'releaseRuntimeClasspath'],
    { cwd: join(ROOT, 'android'), encoding: 'utf8', maxBuffer: 64 << 20 },
  );
  const coords = new Set<string>();
  for (const line of out.split('\n')) {
    if (/\((c|n)\)\s*$/.test(line) || line.includes('project :')) continue;
    // "g:a:v", "g:a:v -> v2" or "g:a:+ -> g2:a2:v2" (replaced by another artifact)
    const m = /---\s+([\w.-]+):([\w.-]+):(\S+)(?:\s+->\s+(?:([\w.-]+):([\w.-]+):)?([\w.-]+))?/.exec(line);
    if (m) coords.add(`${m[4] ?? m[1]}:${m[5] ?? m[2]}:${m[6] ?? m[3]}`);
  }
  return [...coords].sort();
}

const GRADLE_CACHE = join(homedir(), '.gradle/caches/modules-2/files-2.1');
const LOCAL_REPOS = findFiles(join(ROOT, 'node_modules'), (f) => f.endsWith('/local-maven-repo'), true);

function pomPath(group: string, artifact: string, version: string): string | undefined {
  const cached = join(GRADLE_CACHE, group, artifact, version);
  if (existsSync(cached)) {
    for (const hash of readdirSync(cached)) {
      const p = join(cached, hash, `${artifact}-${version}.pom`);
      if (existsSync(p)) return p;
    }
  }
  for (const repo of LOCAL_REPOS) {
    const p = join(repo, ...group.split('.'), artifact, version, `${artifact}-${version}.pom`);
    if (existsSync(p)) return p;
  }
  return undefined;
}

function pomLicense(
  group: string,
  artifact: string,
  version: string,
  depth = 0,
): { name: string; url?: string } | undefined {
  const path = pomPath(group, artifact, version);
  if (!path || depth > 5) return undefined;
  const pom = readFileSync(path, 'utf8');
  const lic = /<licenses>[\s\S]*?<license>([\s\S]*?)<\/license>/.exec(pom)?.[1];
  if (lic) {
    const name = /<name>([\s\S]*?)<\/name>/.exec(lic)?.[1]?.trim() ?? 'see URL';
    const url = /<url>([\s\S]*?)<\/url>/.exec(lic)?.[1]?.trim();
    return { name, ...(url ? { url } : {}) };
  }
  const parent = /<parent>([\s\S]*?)<\/parent>/.exec(pom)?.[1];
  if (!parent) return undefined;
  const get = (tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(parent)?.[1]?.trim();
  const [g, a, v] = [get('groupId'), get('artifactId'), get('version')];
  return g && a && v ? pomLicense(g, a, v, depth + 1) : undefined;
}

/** Maps common spellings from POM files to SPDX identifiers. */
function spdx(name: string): string {
  if (/apache.*2/i.test(name)) return 'Apache-2.0';
  if (/^mit\b|mit license/i.test(name)) return 'MIT';
  if (/bsd.*3|new bsd/i.test(name)) return 'BSD-3-Clause';
  if (/bsd.*2|simplified bsd/i.test(name)) return 'BSD-2-Clause';
  return name;
}

/** Without a license in the POM; checked by hand (project pages). */
const MAVEN_KNOWN: Record<string, { license: string; url: string }> = {};

// ---------- Additionally bundled ----------

// Natively built-in libraries that no POM of their own describes.
const NATIVE: Entry[] = [
  {
    name: 'zxing-cpp (in io.github.zxing-cpp:android)',
    version: '3.1.1',
    license: 'Apache-2.0',
    url: 'https://github.com/zxing-cpp/zxing-cpp',
  },
];

function fontEntries(): Entry[] {
  return ['ibm-plex-sans', 'ibm-plex-mono'].map((f) => {
    const dir = join(ROOT, 'node_modules/@expo-google-fonts', f);
    return {
      name: `IBM Plex ${f.endsWith('mono') ? 'Mono' : 'Sans'} (font)`,
      version: JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version,
      license: 'OFL-1.1',
      text: readFileSync(join(dir, 'LICENSE_FONT'), 'utf8').trim(),
      url: 'https://github.com/IBM/plex',
    };
  });
}

function dataEntries(): Entry[] {
  const { sources } = JSON.parse(readFileSync(join(ROOT, 'assets/stations/stations.json'), 'utf8')) as {
    sources: {
      source: string;
      sourceUrl: string;
      license: string;
      attribution: string;
      stand: string;
      count: number;
    }[];
  };
  // Order as in scripts/fetch-stations.mts: OpenStation, then the remaining names of the 2020 list.
  const names = ['Station list (EVA number, name)', 'Station list, names not in OpenStation'];
  return sources.map((s, i) => ({
    name: names[i]!,
    version: `as of ${s.stand}`,
    license: s.license.startsWith('CC0') ? 'CC0-1.0' : 'CC-BY-4.0',
    text: `${s.attribution}\n${s.source}\n${s.sourceUrl}\nLicence: ${s.license}\n${s.count} entries`,
    url: s.license.split(', ')[1]!,
  }));
}

// ---------- Helpers ----------

function findFiles(dir: string, match: (path: string) => boolean, dirs = false): string[] {
  const out: string[] = [];
  const walk = (d: string, depth: number) => {
    if (depth > 6) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        if (dirs && match(p)) out.push(p);
        else walk(p, depth + 1);
      } else if (!dirs && match(p)) out.push(p);
    }
  };
  walk(dir, 0);
  return out;
}

// ---------- Output ----------

const ours = new Set(['pluszwanzig', '@pluszwanzig/domain', '@pluszwanzig/ticket-parser', 'native-tools']);
const npm = [...new Map([...nativePackages(), ...bundledPackages()])]
  .filter(([name]) => !ours.has(name))
  .map(([, dir]) => npmEntry(dir))
  .sort((a, b) => a.name.localeCompare(b.name));

const unknown: string[] = [];
const maven: Entry[] = mavenCoordinates().map((c) => {
  const [group, artifact, version] = c.split(':') as [string, string, string];
  const known = MAVEN_KNOWN[`${group}:${artifact}`];
  const pom = known ? { name: known.license, url: known.url } : pomLicense(group, artifact, version);
  if (!pom) unknown.push(c);
  return {
    name: `${group}:${artifact}`,
    version,
    license: pom ? spdx(pom.name) : 'unknown',
    ...(pom?.url ? { url: pom.url } : {}),
  };
});

const texts = {
  'Apache-2.0': readFileSync(join(ROOT, 'node_modules/typescript/LICENSE.txt'), 'utf8').trim(),
};

writeFileSync(
  OUT,
  JSON.stringify(
    { data: dataEntries(), fonts: fontEntries(), native: [...NATIVE, ...maven], npm, texts },
    null,
    1,
  ) + '\n',
);
console.log(`npm: ${npm.length}, Maven: ${maven.length}, native: ${NATIVE.length}`);
if (unknown.length) {
  console.error(`No license information (add to MAVEN_KNOWN):\n  ${unknown.join('\n  ')}`);
  process.exitCode = 1;
}
