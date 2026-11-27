// Generates the benchmark corpus: 30 test files (720 tests) and 200 lint sample files (~31k lines).
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';

const pad = (n, w) => String(n).padStart(w, '0');
rmSync('tests', { recursive: true, force: true });
rmSync('lint-sample', { recursive: true, force: true });
mkdirSync('tests');
mkdirSync('lint-sample');

const testTemplate = readFileSync('templates/room.test.ts', 'utf8');
for (let i = 1; i <= 30; i += 1) {
  writeFileSync(`tests/room-${pad(i, 2)}.test.ts`, testTemplate.replaceAll('__N__', pad(i, 2)));
}

const source = readFileSync('src/room.ts', 'utf8');
for (let i = 1; i <= 200; i += 1) {
  const n = pad(i, 3);
  writeFileSync(
    `lint-sample/room-${n}.ts`,
    source
      .replace(/class Room\b/, `class Room${n}`)
      .replace('class RoomError', `class RoomError${n}`)
      .replaceAll('new RoomError(', `new RoomError${n}(`),
  );
}
console.log('Generated 30 test files and 200 lint sample files.');
