// Copies the designer's tokens, mascot and app icons, and the server's API contract, into the app.
// Run: node scripts/sync-design.mjs   (then `npx expo prebuild -p ios` if the icons changed)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const at = (path) => new URL(`../${path}`, import.meta.url);
for (const id of ["a", "b", "c"]) copyFileSync(at(`../Design/variant-${id}/tokens.json`), at(`src/theme/tokens/${id}.json`));
writeFileSync(at("src/assets/slime.json"), JSON.stringify(JSON.parse(readFileSync(at("../Design/mascot/stages.json"), "utf8"))));
copyFileSync(at("../Server/src/lib/contract.ts"), at("src/services/contract.ts"));

mkdirSync(at("assets/icons"), { recursive: true });
const icons = JSON.parse(readFileSync(at("../Design/icons/icons.json"), "utf8"));
writeFileSync(at("src/assets/app-icons.json"), JSON.stringify(icons.map(({ id, pro, name }) => ({ id, pro, name })), null, 2));
for (const icon of icons) copyFileSync(at(`../Design/icons/${icon.png}`), at(`assets/icons/${icon.id}.png`));

// The slime alone, with air around it: splash screen and Android adaptive icon.
const slime = readFileSync(at("../Design/mascot/a/stage-03.svg"), "utf8").replace(/^[\s\S]*?<svg/, "<svg");
const framed = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><g transform="translate(152 132)">${slime.replace("<svg", '<svg x="0" y="0" width="720" height="720"')}</g></svg>`;
writeFileSync(at("assets/icons/foreground.png"), new Resvg(framed, { fitTo: { mode: "width", value: 1024 } }).render().asPng());

// Widgets draw outside the app and cannot use the live drawing, so every look is also a small picture.
mkdirSync(at("assets/slime"), { recursive: true });
const lines = [];
// The honey colour is not a style of its own: it repaints the ink slime. Same colours as HONEY in src/theme/theme.tsx.
const ink = JSON.parse(readFileSync(at("../Design/variant-c/tokens.json"), "utf8")).light;
const HONEY = [[ink.slimeBody, "#F0B23A"], [ink.slimeBodyDeep, "#B9761A"], [ink.slimeHighlight, "#FFF1C4"], [ink.slimeFace, "#3A2406"]];
for (const style of ["a", "b", "c", "honey"]) {
  for (let stage = 1; stage <= 10; stage += 1) {
    const number = String(stage).padStart(2, "0");
    let svg = readFileSync(at(`../Design/mascot/${style === "honey" ? "c" : style}/stage-${number}.svg`), "utf8");
    if (style === "honey") for (const [from, to] of HONEY) svg = svg.replaceAll(new RegExp(from, "gi"), to);
    // A widget is small, so cut the empty air around the slime.
    const box = new Resvg(svg).getBBox();
    const side = Math.max(box.width, box.height);
    const square = svg.replace(/viewBox="[^"]*"/, `viewBox="${box.x - (side - box.width) / 2} ${box.y + box.height - side} ${side} ${side}"`);
    writeFileSync(at(`assets/slime/${style}-${number}.png`), new Resvg(square, { fitTo: { mode: "width", value: 180 } }).render().asPng());
    lines.push(`  "${style}-${number}": require("@assets/slime/${style}-${number}.png"),`);
  }
}
writeFileSync(at("src/assets/slime-pictures.ts"), `// Written by scripts/sync-design.mjs.\nexport const SLIME_PICTURES: Record<string, number> = {\n${lines.join("\n")}\n};\n`);

// Pictures for the demo data, with real words on them so that text recognition has something to read.
mkdirSync(at("assets/demo"), { recursive: true });
const words = (rows, x, y, step, size, fill, weight = 500) => rows.map((row, index) => `<text x="${x}" y="${y + index * step}" font-family="Helvetica" font-size="${size}" font-weight="${weight}" fill="${fill}">${row}</text>`).join("");
const demo = {
  receipt: [900, 1200, `<rect width="900" height="1200" fill="#8a9b8e"/><path d="M170 90h560v1010l-56-40-56 40-56-40-56 40-56-40-56 40-56-40-56 40-56-40-56 40z" fill="#fff"/>${words(["HARDWARE STORE"], 230, 190, 60, 48, "#222", 700)}${words(["White paint   21.90", "Brush x2       7.80", "Masking tape   4.50", "TOTAL EUR    34.20"], 230, 320, 110, 42, "#333")}${words(["Thank you!"], 230, 860, 50, 40, "#555")}`],
  board: [1200, 900, `<rect width="1200" height="900" fill="#6d7f94"/><rect x="70" y="70" width="1060" height="720" rx="14" fill="#fff"/>${words(["Launch plan"], 140, 190, 60, 72, "#1c5fc2", 700)}${words(["1. Fix onboarding", "2. Record a demo video", "3. Send the build to testers"], 140, 330, 120, 56, "#c0392b")}<path d="M860 260c120-60 200 40 120 120s-200-20-120-120z" fill="none" stroke="#2f8f4e" stroke-width="10"/>`],
  chat: [780, 1690, `<rect width="780" height="1690" fill="#fbfbfd"/><rect width="780" height="150" fill="#eceff6"/>${words(["Maria"], 330, 100, 50, 46, "#222", 700)}<rect x="40" y="220" width="560" height="110" rx="50" fill="#e6e9f2"/>${words(["Are we meeting on Friday?"], 80, 290, 50, 40, "#222")}<rect x="250" y="370" width="490" height="110" rx="50" fill="#4a8df0"/>${words(["Yes, at 18:30 as usual"], 290, 440, 50, 40, "#fff")}<rect x="40" y="520" width="520" height="110" rx="50" fill="#e6e9f2"/>${words(["I will bring the cake"], 80, 590, 50, 40, "#222")}`],
};
for (const [name, [width, height, body]] of Object.entries(demo)) {
  writeFileSync(at(`assets/demo/${name}.png`), new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${body}</svg>`, { fitTo: { mode: "width", value: width } }).render().asPng());
}
