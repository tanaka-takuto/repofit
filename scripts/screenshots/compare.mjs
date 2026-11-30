import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const reference = fileURLToPath(new URL("./baselines", import.meta.url));
const output = resolve("artifacts/screenshots");
const actual = join(output, "actual");
const failures = join(output, "differences");

const images = async (directory) =>
  (await readdir(directory)).filter((file) => file.endsWith(".png")).sort();

await rm(failures, { recursive: true, force: true });
const expectedImages = await images(reference);
const actualImages = await images(actual);
if (expectedImages.length === 0 || expectedImages.join("\n") !== actualImages.join("\n")) {
  throw new Error(
    `Screenshot names differ. Expected [${expectedImages.join(", ")}], got [${actualImages.join(", ")}].`,
  );
}

for (const name of expectedImages) {
  const expectedPath = join(reference, name);
  const expected = PNG.sync.read(await readFile(expectedPath));
  const current = PNG.sync.read(await readFile(join(actual, name)));
  const { width, height } = expected;
  const sameSize = width === current.width && height === current.height;
  let diff;
  if (sameSize) {
    diff = new PNG({ width, height });
    const changed = pixelmatch(expected.data, current.data, diff.data, width, height, {
      threshold: 0.1,
      includeAA: true,
    });
    if (changed === 0) {
      console.log(`Matched ${name}`);
      continue;
    }
    console.error(`${name}: ${changed} changed pixels`);
  } else {
    console.error(`${name}: expected ${width}×${height}, got ${current.width}×${current.height}`);
  }

  await mkdir(failures, { recursive: true });
  await copyFile(expectedPath, join(failures, `expected-${name}`));
  if (diff) await writeFile(join(failures, `diff-${name}`), PNG.sync.write(diff));
  process.exitCode = 1;
}
