import { readFileSync } from "node:fs";

const SHA = "[0-9a-f]{40}";
const ALLOWED = [
  /^\.\/\S*$/,
  /^leniva-ab\/[\w.-]+\/\.github\/workflows\/\S+@main$/,
  new RegExp(`^leniva-ab/[\\w.-]+/\\S+@${SHA}(\\s+#\\s.*)?$`),
  new RegExp(`^(actions|github)/[\\w.-]+(/[\\w./-]+)?@${SHA}\\s+# v\\d+\\.\\d+\\.\\d+(-[0-9A-Za-z.-]+)?$`),
];

export function checkUses(text) {
  const problems = [];
  const strip = (v) => v.replace(/^(["'])(.*)\1(\s+#.*)?$/, "$2$3");
  text.split("\n").forEach((line, i) => {
    const found = [];
    const block = /^\s*(?:-\s+)?uses:\s*(.*?)\s*$/.exec(line);
    if (block) found.push(block[1]);
    else for (const m of line.matchAll(/[{,]\s*uses:\s*([^,}]*)/g)) found.push(m[1].trim());
    for (const value of found) {
      if (!ALLOWED.some((re) => re.test(strip(value)))) {
        problems.push(`line ${i + 1}: unpinned or disallowed uses: ${value}`);
      }
    }
  });
  return problems;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  let bad = 0;
  for (const file of process.argv.slice(2)) {
    for (const p of checkUses(readFileSync(file, "utf8"))) {
      console.error(`${file}: ${p}`);
      bad++;
    }
  }
  process.exit(bad ? 1 : 0);
}
