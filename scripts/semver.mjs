const TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;

export function isTag(value) {
  return typeof value === "string" && TAG.test(value);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const version = process.argv[2] ?? "";
  if (!isTag(version)) {
    console.error(`not a semver tag (vMAJOR.MINOR.PATCH[-pre]): ${JSON.stringify(version)}`);
    process.exit(1);
  }
}
