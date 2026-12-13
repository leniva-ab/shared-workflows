import { readFileSync } from "node:fs";

const SHA = "[0-9a-f]{40}";
const ALLOWED = [
  /^\.\/\S*$/,
  new RegExp(`^leniva-ab/[\\w.-]+/\\S+@(main|${SHA})(\\s+#\\s.*)?$`),
  new RegExp(`^(actions|github)/[\\w.-]+(/[\\w./-]+)?@${SHA}\\s+# v\\d+\\.\\d+\\.\\d+(-[0-9A-Za-z.-]+)?$`),
];

export function checkUses(text) {
  const problems = [];
  text.split("\n").forEach((line, i) => {
    const m = /^\s*(?:-\s+)?uses:\s*(.*?)\s*$/.exec(line);
    if (!m) return;
    if (!ALLOWED.some((re) => re.test(m[1]))) {
      problems.push(`line ${i + 1}: unpinned or disallowed uses: ${m[1]}`);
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
