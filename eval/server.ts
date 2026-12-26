/** Asks a model of the phone on the Mac, in the same words and with the same settings as src/services/phone-ai.ts. */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Ask } from "../src/lib/note-tasks";

export const OUT = ".tmp-run/eval";
const wait = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });
const PORT = Number(process.env.PORT ?? 8099);
/** KEEP=1 asks only what was not asked before, REPLAY=1 takes the answers of the last run again: to see what a change of the code after the model does, in a second. */
export const isReplay = process.env.REPLAY !== undefined;
export const recorded = async <T>(name: string, question: unknown, work: () => Promise<T>): Promise<T> => {
  const file = `${OUT}/answers/${name}-${createHash("sha1").update(JSON.stringify(question)).digest("hex")}.json`;
  if (isReplay || (process.env.KEEP !== undefined && existsSync(file))) return JSON.parse(readFileSync(file, "utf8")) as T;
  const answer = await work();
  mkdirSync(`${OUT}/answers`, { recursive: true });
  writeFileSync(file, JSON.stringify(answer));
  return answer;
};
export const askServer: Ask = async ({ system, examples, input, schema }) => {
  const response = await fetch(`http://127.0.0.1:${PORT}/v1/chat/completions`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "system", content: system }, ...examples, { role: "user", content: input }],
      response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } },
      chat_template_kwargs: { enable_thinking: false }, temperature: 0, repeat_penalty: Number(process.env.PENALTY ?? 1.05), max_tokens: 1200, cache_prompt: true,
    }),
  });
  const body = (await response.json()) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
  const content = body.choices?.[0]?.message?.content;
  if (content === undefined) throw new Error(body.error?.message ?? `HTTP ${response.status}`);
  return content;
};
/** One word, and how much likelier "yes" is than "no". On the phone: `n_predict: 1`, `n_probs` and `completion_probabilities`. */
export const judgeServer = async (question: string): Promise<number> => {
  const response = await fetch(`http://127.0.0.1:${PORT}/v1/chat/completions`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: question }], chat_template_kwargs: { enable_thinking: false }, temperature: 0, max_tokens: 1, logprobs: true, top_logprobs: 20 }),
  });
  const body = (await response.json()) as { choices?: { logprobs?: { content?: { top_logprobs: { token: string; logprob: number }[] }[] } }[] };
  const top = body.choices?.[0]?.logprobs?.content?.[0]?.top_logprobs;
  if (top === undefined) throw new Error(`HTTP ${response.status}`);
  const of = (word: string): number => Math.max(-20, ...top.filter(({ token }) => token.trim().toLowerCase() === word).map(({ logprob }) => logprob));
  return of("yes") - of("no");
};
export const withServer = async <T>(file: string, work: () => Promise<T>): Promise<T> => {
  if (isReplay) return work();
  // WHY: a server left from an earlier run answers on the same port, and one model is then measured under the name of another.
  if (await fetch(`http://127.0.0.1:${PORT}/health`).then(() => true, () => false)) throw new Error(`port ${PORT} is taken by another server`);
  const server = spawn(process.env.LLAMA_SERVER ?? "", ["-m", file, "--port", String(PORT), "-c", "4096", "-np", "1", "-ngl", "99", "--jinja"], { stdio: "ignore" });
  try {
    for (let tries = 0; ; tries += 1) {
      const isUp = await fetch(`http://127.0.0.1:${PORT}/health`).then(({ ok }) => ok, () => false);
      if (isUp) break;
      if (tries > 240 || server.exitCode !== null) throw new Error("llama-server did not start");
      await wait(500);
    }
    return await work();
  } finally {
    server.kill("SIGKILL");
    await wait(1500);
  }
};
