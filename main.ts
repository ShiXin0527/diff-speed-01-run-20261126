// Driver for the diff-speed entry: read every case, answer each one with the
// faster solve.js, and write the answers out in the cases' order.
//
// The harness runs `node main.ts` (Node 22) in a container where the cases
// live in /input/cases.json and the answers go to /output/answers.json. When
// the same files are run outside a container, MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR stand in for /input and /output.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// The house baseline runs with incremental marking off, and an entry may tune
// V8's flags the same way. Set it before solve.js is imported so all of its
// work runs under it.
setFlagsFromString('--no-incremental-marking');

// solve.js is a plain .js module, so import it by URL and type it by the
// contract it keeps: run(input) answers one case.
const solve = (await import(new URL('./solve.js', import.meta.url).href)) as {
  run: (input: unknown) => unknown;
};

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

type DiffCase = { id: string; input: unknown };

const cases = JSON.parse(readFileSync(join(inputDir, 'cases.json'), 'utf8')) as DiffCase[];
const answers = cases.map((c) => solve.run(c.input));

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'answers.json'), JSON.stringify(answers));
