import { type ComponentProps, useRef, useState } from "react";
import { classNames } from "./class-names.js";

const inputClass =
  "min-h-7 w-full min-w-0 select-text rounded border border-control bg-surface px-2 text-[13px] text-ink aria-invalid:border-failed disabled:opacity-60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      spellCheck={false}
      autoComplete="off"
      className={classNames(inputClass, className)}
      {...props}
    />
  );
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      spellCheck={false}
      className={classNames(inputClass, "resize-y py-1", className)}
      {...props}
    />
  );
}

interface SavedInputProps
  extends Omit<ComponentProps<"input">, "value" | "onChange"> {
  value: string;
  check?(value: string): string | undefined;
  onSave(value: string): Promise<boolean>;
}

export function SavedInput({
  value,
  check,
  onSave,
  ...props
}: SavedInputProps) {
  const [draft, setDraft] = useState<string>();
  const [saved, setSaved] = useState<{ text: string; over: string }>();
  if (saved && saved.over !== value) setSaved(undefined);
  const current = saved?.over === value ? saved.text : value;
  const text = draft ?? current;
  const problem = draft === undefined ? undefined : check?.(text.trim());
  const saving = useRef<string>(undefined);
  const save = async () => {
    const next = text.trim();
    if (draft === undefined || problem !== undefined) return;
    if (saving.current === next) return;
    if (next !== (saving.current ?? current)) {
      saving.current = next;
      const isSaved = await onSave(next);
      if (saving.current === next) saving.current = undefined;
      if (isSaved) setSaved({ text: next, over: value });
    }
    setDraft((typed) => (typed?.trim() === next ? undefined : typed));
  };
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <Input
        {...props}
        value={text}
        aria-invalid={problem !== undefined}
        onChange={({ target }) => setDraft(target.value)}
        onBlur={save}
        onKeyDown={({ key }) => {
          if (key === "Enter") void save();
          if (key === "Escape") setDraft(undefined);
        }}
      />
      {problem !== undefined && <FieldProblem>{problem}</FieldProblem>}
    </span>
  );
}

export function FieldProblem(props: ComponentProps<"span">) {
  return <span role="alert" className="text-xs text-failed" {...props} />;
}
