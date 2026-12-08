#!/usr/bin/env node

// Summarises a .cpuprofile, as `tools/map-bench.js --profile` writes them: self time by function, the biggest first.
//
//   node tools/cpu-profile-summary.js <file.cpuprofile> [how many]

const fs = require('fs');
const profile = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const top = Number(process.argv[3] ?? 25);
const byId = new Map(profile.nodes.map((node) => [node.id, node]));
const self = new Map();
const deltas = profile.timeDeltas;
let total = 0;
profile.samples.forEach((id, index) => {
  const dt = deltas[index] ?? 0;
  self.set(id, (self.get(id) ?? 0) + dt);
  total += dt;
});
const byFunction = new Map();
for (const [id, time] of self) {
  const { functionName, url, lineNumber, columnNumber } =
    byId.get(id).callFrame;
  const key = `${functionName || '(anonymous)'} ${url.split('/').pop()}:${
    lineNumber + 1
  }:${columnNumber + 1}`;
  byFunction.set(key, (byFunction.get(key) ?? 0) + time);
}
console.log(`total ${(total / 1000).toFixed(0)} ms`);
[...byFunction]
  .sort((a, b) => b[1] - a[1])
  .slice(0, top)
  .forEach(([key, time]) =>
    console.log(
      `${(time / 1000).toFixed(0).padStart(6)} ms ${((100 * time) / total)
        .toFixed(1)
        .padStart(5)}%  ${key}`
    )
  );
