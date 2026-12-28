// Asks every address of every file that the app downloads: is it there, does it have the right size and sum, does it give a piece from the middle.
// A new owner of the app gets the model from these addresses, so a dead one has to be seen before a build and not after it.
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const load = async (file) => {
  const code = execFileSync("npx", ["rolldown", file, "--platform", "node", "--format", "esm", "--log-level", "silent", "--external", "expo"], { encoding: "utf8" });
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
};
const { PHONE_MODELS } = await load("src/lib/phone-models.ts");
// The speech module needs iOS to be imported, so its list is read as text.
const speech = readFileSync("modules/kapka-asr/index.ts", "utf8");
const revision = speech.match(/REVISION = "(\w+)"/)[1];
const templates = [...speech.match(/urls: \[(.+)\]/)[1].matchAll(/`([^`]+)`/g)].map(([, url]) => url);
const packs = [...speech.matchAll(/hosted\("([^"]+)"\)[^}]*?bytes: ([\d_]+), rawBytes: [\d_]+, sha256: "(\w+)"(?:,[^}]*?repacked: \{ bytes: ([\d_]+))?/g)]
  .map(([, name, bytes, sha256, repacked]) => ({ name, repacked: Number(repacked?.replaceAll("_", "")) || null, bytes: Number(bytes.replaceAll("_", "")), sha256, urls: templates.map((url) => url.replace("${REVISION}", revision).replace("${fileName}", name)) }));
if (PHONE_MODELS.length === 0 || packs.length !== 3 || templates.length < 2) throw new Error("The lists of files were not read");

// WHY: a connection that never opened says nothing about the file, and some networks lose one new connection in five (28 Dec 2026). Only that is asked again; an answer of the server, good or bad, counts at once.
const ask = async (url, options, tries = 4) => {
  try { return await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) }); }
  catch (error) { if (error.cause?.code !== "UND_ERR_CONNECT_TIMEOUT" || tries === 1) throw error; return ask(url, options, tries - 1); }
};
const look = async ({ bytes, sha256 }, url) => {
  const head = await ask(url, { method: "HEAD", redirect: "manual" });
  const sum = head.headers.get("x-linked-etag")?.replaceAll('"', "") ?? null;
  const whole = await ask(url, { method: "HEAD" });
  if (whole.status !== 200) return `HEAD ${whole.status}`;
  if (sum !== null && sum !== sha256) return `another file: ${sum}`;
  const from = Math.floor(bytes / 2);
  const piece = await ask(url, { headers: { range: `bytes=${from}-${from + 31}` } });
  const range = piece.headers.get("content-range");
  await piece.body?.cancel();
  return piece.status === 206 && range === `bytes ${from}-${from + 31}/${bytes}` ? null : `piece ${piece.status}, ${range}`;
};
let bad = 0;
for (const file of [...PHONE_MODELS, ...packs]) for (const [index, url] of file.urls.entries()) {
  const problem = await look(index > 0 && file.repacked ? { ...file, bytes: file.repacked } : file, url).catch((error) => String(error.cause ?? error));
  if (problem !== null) bad += 1;
  console.log(`${problem === null ? "ok " : "BAD"} ${file.name}, ${file.bytes} bytes, ${new URL(url).host}${problem === null ? "" : `: ${problem}`}`);
}
if (bad > 0) { console.error(`${bad} of the addresses do not give the file`); process.exit(1); }
