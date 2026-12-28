const LEGACY = "0.8/Mangahub";
const NATIVE = "0.9/Mangahub";
const MANIFEST = "0.8/versioning.json";
const ADAPTER = "src/mangahub9.js";
const ID = "Mangahub9";

export async function packageMangahub9(root = ".") {
  const read = (path) => Bun.file(`${root}/${path}`);
  const write = (path, data) => Bun.write(`${root}/0.8/${ID}/${path}`, data, { createPath: true });
  const catalog = await read(MANIFEST).json();
  const entry = catalog.sources.find(({ id }) => id === ID);
  if (!entry) throw new Error(`Missing ${ID} in ${MANIFEST}`);
  const info = await read(`${NATIVE}/info.json`).json();
  const native = await read(`${NATIVE}/index.js`).text();
  const legacy = await read(`${LEGACY}/source.js`).text();
  const adapter = await Bun.file(ADAPTER).text();
  if (entry.version !== info.version) {
    entry.version = info.version;
    catalog.buildTime = new Date().toISOString();
    await Bun.write(read(MANIFEST), JSON.stringify(catalog, null, 2) + "\n");
  }

  const bundle = [
    legacy,
    ";((ROOT) => {",
    `const ENTRY = ${JSON.stringify(entry)};`,
    "function loadNative() {",
    native,
    `return source[${JSON.stringify(info.id)}];`,
    "}",
    adapter,
    "})(this);\n"
  ].join("\n");
  await write("source.js", bundle);
  const icon = await read(`${NATIVE}/static/${info.icon}`).arrayBuffer();
  const png = info.icon.endsWith(".svg")
    ? Buffer.from(new TextDecoder().decode(icon).match(/base64,([^"]+)/)[1], "base64")
    : icon;
  await write("includes/icon.png", png);
  for (const file of ["LICENSE", "THIRD_PARTY.md"]) {
    await write(`includes/${file}`, read(`${LEGACY}/includes/${file}`));
  }
  await write("NOTICE.txt", await read(`${NATIVE}/NOTICE.txt`).text() +
    "\nHailXD packaged the 0.9 extension as Mangahub9 for the 0.8 catalog on 2026-12-29.\n" +
    "Adapter and packaging source: https://github.com/HailXD/pb-extensions\n");
}

if (import.meta.main) await packageMangahub9(Bun.argv[2]);
