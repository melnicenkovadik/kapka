import { z } from "zod";
import { AiError } from "./errors";
import { EDIT_PROMPT, STRUCTURE_PROMPT, editInput, finishEdit, finishStructure, structureInput } from "./prompts";
import { type TextModel, modelEditSchema, modelStructureSchema } from "./types";

export type Prompt = {
  system: string;
  input: string;
  /** JSON Schema of the answer. A local runtime should enforce it too, e.g. with a grammar. */
  schema: { name: string; json: Record<string, unknown> };
  signal?: AbortSignal | undefined;
};
/** Sends one prompt to a model and returns its raw text, which should be JSON. */
export type Generate = (prompt: Prompt) => Promise<string>;

const jsonSchema = (schema: z.ZodType): Record<string, unknown> => {
  const json: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  // WHY: vendors reject keywords they do not know.
  delete json.$schema;
  return json;
};

/** Small local models like to wrap JSON in a code fence or a sentence. */
const readAnswer = <T extends z.ZodType>(schema: T, raw: string): z.infer<T> => {
  try {
    return schema.parse(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)));
  } catch {
    throw new AiError("bad_output");
  }
};

/** Turns any "prompt in, text out" function into a model that sorts and edits notes. */
export const createTextModel = (engine: string, generate: Generate): TextModel => {
  const ask = async <T extends z.ZodType>(schema: T, name: string, system: string, input: string, signal?: AbortSignal): Promise<z.infer<T>> =>
    readAnswer(schema, await generate({ system, input, schema: { name, json: jsonSchema(schema) }, signal }));

  return {
    engine,
    answer: ({ system, input, schema }, options) => generate({ system, input, schema: { name: "answer", json: schema }, signal: options?.signal }),
    structure: async (request, options) =>
      finishStructure(
        await ask(modelStructureSchema, "filed_note", STRUCTURE_PROMPT, structureInput(request), options?.signal),
        request,
      ),
    edit: async (request, options) => {
      const text = finishEdit(await ask(modelEditSchema, "edited_note", EDIT_PROMPT, editInput(request), options?.signal), request);
      if (text === null) throw new AiError("bad_output");
      return text;
    },
  };
};
