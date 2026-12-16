import fs from 'node:fs';
import path from 'node:path';

const kioskPath = path.resolve(process.cwd(), 'public', 'kiosk.html');
const html = fs.readFileSync(kioskPath, 'utf8');

const errors = [];

// 1. Keine ES-Module / externen Skripte
if (/<script[^>]+type\s*=\s*["']module["']/i.test(html)) {
  errors.push('Verboten: <script type="module"> gefunden.');
}
if (/<script[^>]+src\s*=/i.test(html)) {
  errors.push('Verboten: externes <script src=...> gefunden.');
}

// 2. CSS-Prüfung (Safari 12 Kompatibilität)
const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
if (!styleMatch) {
  errors.push('Kein <style>-Block gefunden.');
} else {
  const css = styleMatch[1];
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/(^|[\s;{])(gap|row-gap|column-gap)\s*:/im.test(cssWithoutComments)) {
    errors.push('Verboten in Safari 12 Flex: gap / row-gap / column-gap gefunden.');
  }
  if (/backdrop-filter\s*:/i.test(cssWithoutComments)) {
    errors.push('Verboten (RAM/Safari 12): backdrop-filter gefunden.');
  }
  if (/\b(clamp|min|max)\s*\(/i.test(cssWithoutComments)) {
    errors.push('Verboten in Safari 12 CSS: clamp()/min()/max() gefunden.');
  }
  if (/@keyframes/i.test(cssWithoutComments)) {
    errors.push('Verboten (1 GB RAM): @keyframes gefunden.');
  }
}

function stripCommentsAndStrings(code) {
  let out = '';
  let i = 0;
  let state = 'code'; // code | lineComment | blockComment | single | double | regex
  let prevNonSpace = '';

  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];

    if (state === 'lineComment') {
      if (ch === '\n') {
        out += '\n';
        state = 'code';
      }
      i++;
      continue;
    }

    if (state === 'blockComment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i += 2;
      } else {
        if (ch === '\n') out += '\n';
        i++;
      }
      continue;
    }

    if (state === 'single') {
      if (ch === '\\') {
        i += 2;
      } else if (ch === "'") {
        out += "''";
        state = 'code';
        prevNonSpace = "'";
        i++;
      } else {
        i++;
      }
      continue;
    }

    if (state === 'double') {
      if (ch === '\\') {
        i += 2;
      } else if (ch === '"') {
        out += '""';
        state = 'code';
        prevNonSpace = '"';
        i++;
      } else {
        i++;
      }
      continue;
    }

    if (state === 'regex') {
      if (ch === '\\') {
        i += 2;
      } else if (ch === '/') {
        out += '/r/';
        state = 'code';
        prevNonSpace = '/';
        i++;
      } else {
        i++;
      }
      continue;
    }

    // state === 'code'
    if (ch === '/' && next === '/') {
      state = 'lineComment';
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      state = 'blockComment';
      i += 2;
      continue;
    }
    if (ch === "'") {
      state = 'single';
      i++;
      continue;
    }
    if (ch === '"') {
      state = 'double';
      i++;
      continue;
    }
    if (ch === '/' && (prevNonSpace === '' || '([,=!:?&|;{}\n'.includes(prevNonSpace))) {
      state = 'regex';
      i++;
      continue;
    }

    out += ch;
    if (!/\s/.test(ch)) {
      prevNonSpace = ch;
    }
    i++;
  }

  return out;
}

// 3. JavaScript-Prüfung (streng ES5)
const scriptMatch = html.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
if (!scriptMatch) {
  errors.push('Kein <script>-Block gefunden.');
} else {
  const js = scriptMatch[1];

  try {
    new Function(js);
  } catch (syntaxErr) {
    errors.push(`JavaScript-Syntaxfehler in kiosk.html: ${syntaxErr.message}`);
  }

  const jsClean = stripCommentsAndStrings(js);

  const forbiddenPatterns = [
    { name: 'const-Deklaration', re: /\bconst\s+/ },
    { name: 'let-Deklaration', re: /\blet\s+/ },
    { name: 'Arrow Function (=>)', re: /=>/ },
    { name: 'Template Literal (`)', re: /`/ },
    { name: 'Optional Chaining (?.)', re: /\?\./ },
    { name: 'Nullish Coalescing (??)', re: /\?\?/ },
    { name: 'async-Keyword', re: /\basync\b/ },
    { name: 'await-Keyword', re: /\bawait\b/ },
    { name: 'fetch()-Aufruf', re: /\bfetch\s*\(/ },
    { name: 'Promise-Nutzung', re: /\bPromise\b/ },
    { name: 'class-Keyword', re: /\bclass\s+[A-Z]/ },
    { name: 'Spread/Rest (...)', re: /\.\.\./ }
  ];

  for (const rule of forbiddenPatterns) {
    if (rule.re.test(jsClean)) {
      errors.push(`Verboten in iOS 12 ES5-Skript: ${rule.name} gefunden.`);
    }
  }

  if (!/new\s+XMLHttpRequest\s*\(/.test(jsClean)) {
    errors.push('XMLHttpRequest fehlt im Kiosk-Skript.');
  }
}

if (errors.length > 0) {
  console.error('❌ kiosk.html iOS-12-Prüfung fehlgeschlagen:');
  for (const err of errors) {
    console.error('  - ' + err);
  }
  process.exit(1);
}

console.log('✅ public/kiosk.html besteht alle iOS 12.5.8 / Safari 12 / ES5-Checks!');
