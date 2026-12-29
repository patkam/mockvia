import { z } from "zod";

export interface Tool {
  name: string;
  description: string;
  input: z.ZodObject;
  isReading: boolean;
  isDestructive: boolean;
  run(input: unknown): Promise<string>;
}

interface ToolDefinition<Input extends z.ZodObject> {
  name: string;
  description: string;
  input: Input;
  isReading?: boolean;
  isDestructive?: boolean;
  run(input: z.infer<Input>): Promise<string>;
}

export function defineTool<Input extends z.ZodObject>({
  isReading = false,
  isDestructive = false,
  run,
  ...definition
}: ToolDefinition<Input>): Tool {
  return {
    ...definition,
    isReading,
    isDestructive,
    run: (input) => run(input as z.infer<Input>),
  };
}

export const noInput = z.strictObject({});

export const session = z
  .string()
  .min(1)
  .optional()
  .describe("ชื่อ session (header X-Mockvia-Session) ไม่ใส่คือค่ากลาง");

export function toJson(value: unknown): string {
  return JSON.stringify(value);
}
