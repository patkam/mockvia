import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { json } from "@codemirror/lang-json";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { type Diagnostic, linter, lintGutter } from "@codemirror/lint";
import { Compartment, EditorState } from "@codemirror/state";
import {
  Decoration,
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
  MatchDecorator,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { templateProblem } from "@mockvia/schema";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../../app/failures.js";
import {
  formatJson,
  type JsonProblem,
  jsonProblem,
  minifyJson,
} from "../../model/json-text.js";
import type { Suggestion } from "../../model/suggestions.js";
import { Button } from "./button.js";
import { CopyButton } from "./copy-button.js";
import { FieldProblem } from "./input.js";

interface TextProblem {
  offset: number;
  length: number;
  message: string;
}

export interface JsonEditorProps {
  label: string;
  value: string;
  onChange?(value: string): void;
  suggestions?: readonly Suggestion[];
  templates?: boolean;
  optional?: boolean;
  minLines?: number;
}

const template = /\{\{.*?\}\}/g;
const colors = HighlightStyle.define([
  { tag: tags.propertyName, color: "var(--color-accent-ink)" },
  { tag: tags.string, color: "var(--color-passed)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--color-warning)" },
  { tag: [tags.brace, tags.squareBracket], color: "var(--color-muted)" },
]);
const look = EditorView.theme({
  "&": { fontSize: "12.5px", backgroundColor: "var(--color-surface)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--font-mono)",
    lineHeight: "1.6",
    maxHeight: "46vh",
  },
  ".cm-content": { caretColor: "var(--color-ink)", padding: "6px 0" },
  ".cm-cursor": { borderLeftColor: "var(--color-ink)" },
  ".cm-gutters": {
    backgroundColor: "var(--color-head)",
    color: "var(--color-muted)",
    border: "none",
  },
  ".cm-activeLine": { backgroundColor: "transparent" },
  "&.cm-focused .cm-activeLine": { backgroundColor: "var(--color-faint)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "var(--color-accent-soft) !important",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--color-surface)",
    border: "1px solid var(--color-control)",
    color: "var(--color-ink)",
  },
  ".cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "var(--color-selected)",
    color: "var(--color-ink)",
  },
  ".cm-template": {
    borderRadius: "3px",
    backgroundColor: "var(--color-accent-soft)",
    color: "var(--color-accent-ink)",
  },
  ".cm-template *": { color: "inherit" },
});

const templateMarks = (() => {
  const marker = new MatchDecorator({
    regexp: template,
    decoration: Decoration.mark({ class: "cm-template" }),
  });
  return ViewPlugin.define(
    (view) => ({
      marks: marker.createDeco(view),
      update(update: ViewUpdate) {
        this.marks = marker.updateDeco(update, this.marks);
      },
    }),
    { decorations: ({ marks }) => marks },
  );
})();

function unescaped(slot: string): string {
  try {
    return JSON.parse(`"${slot}"`);
  } catch {
    return slot;
  }
}

function templateProblems(text: string): TextProblem[] {
  return [...text.matchAll(template)].flatMap(({ 0: slot, index }) => {
    const message = templateProblem(unescaped(slot));
    return message ? [{ offset: index, length: slot.length, message }] : [];
  });
}

export function templateSource(suggestions: () => readonly Suggestion[]) {
  return (context: CompletionContext): CompletionResult | null => {
    const typed = context.matchBefore(/\{\{[^{}|]*/);
    if (!typed) return null;
    const { state } = context;
    return {
      from: typed.from + 2,
      validFor: /^[^{}|]*$/,
      options: suggestions().map(({ label, detail }) => ({
        label,
        detail,
        type: "variable",
        apply: (view, _completion, from, to) => {
          const closed = state.sliceDoc(to, to + 2) === "}}";
          view.dispatch({
            changes: { from, to, insert: closed ? label : `${label}}}` },
            selection: { anchor: from + label.length + 2 },
            userEvent: "input.complete",
          });
        },
      })),
    };
  };
}

function useProblemText() {
  const { t } = useTranslation("editor");
  return ({ code, text, line, column }: JsonProblem) =>
    t(`json.${code}`, { text: text.slice(0, 20), line, column });
}

export function JsonEditor({
  label,
  value,
  onChange,
  suggestions = [],
  templates = false,
  optional = false,
  minLines = 6,
}: JsonEditorProps) {
  const { t } = useTranslation("editor");
  const problemText = useProblemText();
  const holder = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  const settings = useRef(new Compartment());
  const isEditable = onChange !== undefined;

  const problem = useMemo(
    () => (optional && value.trim() === "" ? undefined : jsonProblem(value)),
    [optional, value],
  );
  const wrongTemplates = useMemo(
    () => (templates ? templateProblems(value) : []),
    [templates, value],
  );
  const latest = useRef({
    onChange,
    suggestions,
    diagnostics: [] as Diagnostic[],
  });
  latest.current = {
    onChange,
    suggestions,
    diagnostics: [
      ...(problem
        ? [
            {
              from: problem.offset,
              to: problem.offset + problem.text.length,
              severity: "error" as const,
              message: problemText(problem),
            },
          ]
        : []),
      ...wrongTemplates.map(({ offset, length, message }) => ({
        from: offset,
        to: offset + length,
        severity: "error" as const,
        message,
      })),
    ],
  };

  const replace = (change: (text: string) => string | undefined) => {
    const editor = view.current;
    if (!editor || editor.state.readOnly) return false;
    const before = editor.state.doc.toString();
    const next = change(before);
    if (next === undefined || next === before) return next !== undefined;
    editor.dispatch({
      changes: { from: 0, to: before.length, insert: next },
      userEvent: "input.format",
    });
    return true;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: the editor is made once and reads the latest props
  useEffect(() => {
    const editor = new EditorView({
      parent: holder.current as HTMLDivElement,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          foldGutter(),
          lintGutter(),
          history(),
          drawSelection(),
          bracketMatching(),
          closeBrackets(),
          highlightActiveLine(),
          indentUnit.of("  "),
          json(),
          syntaxHighlighting(colors),
          look,
          EditorView.lineWrapping,
          settings.current.of([]),
          templates ? templateMarks : [],
          autocompletion({
            override: [templateSource(() => latest.current.suggestions)],
          }),
          linter(({ state }) =>
            latest.current.diagnostics.filter(
              ({ to }) => to <= state.doc.length,
            ),
          ),
          keymap.of([
            {
              key: "Mod-b",
              preventDefault: true,
              run: () => replace(formatJson) || true,
            },
            ...closeBracketsKeymap,
            ...completionKeymap,
            ...foldKeymap,
            ...historyKeymap,
            ...defaultKeymap,
            indentWithTab,
          ]),
          EditorView.domEventHandlers({
            paste: (event, { state, dispatch }) => {
              const text = event.clipboardData?.getData("text/plain") ?? "";
              const { from, to } = state.selection.main;
              const isWhole =
                state.sliceDoc(0, from).trim() === "" &&
                state.sliceDoc(to).trim() === "";
              const formatted =
                isWhole && !state.readOnly && !text.trim().includes("\n")
                  ? formatJson(text)
                  : undefined;
              if (formatted === undefined) return false;
              event.preventDefault();
              dispatch({
                changes: { from: 0, to: state.doc.length, insert: formatted },
                selection: { anchor: formatted.length },
                userEvent: "input.paste",
              });
              return true;
            },
          }),
          EditorView.updateListener.of(({ docChanged, state }) => {
            if (docChanged) latest.current.onChange?.(state.doc.toString());
          }),
        ],
      }),
    });
    view.current = editor;
    return () => editor.destroy();
  }, []);

  useEffect(() => {
    view.current?.dispatch({
      effects: settings.current.reconfigure([
        EditorView.contentAttributes.of({ "aria-label": label }),
        EditorState.readOnly.of(!isEditable),
        EditorView.theme({
          ".cm-content": { minHeight: `${minLines * 1.6}em` },
        }),
      ]),
    });
  }, [isEditable, label, minLines]);

  useEffect(() => {
    const editor = view.current;
    const before = editor?.state.doc.toString();
    if (!editor || before === value) return;
    editor.dispatch({
      changes: { from: 0, to: before?.length ?? 0, insert: value },
    });
  }, [value]);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex items-center gap-1">
        {isEditable && (
          <>
            <Button
              size="small"
              title={t("formatHint")}
              disabled={problem !== undefined}
              onClick={() => replace(formatJson)}
            >
              {t("format")}
            </Button>
            <Button
              size="small"
              disabled={problem !== undefined}
              onClick={() => replace(minifyJson)}
            >
              {t("minify")}
            </Button>
          </>
        )}
        <CopyButton text={value} />
      </div>
      <div
        ref={holder}
        className="min-w-0 select-text overflow-hidden rounded border border-control focus-within:border-accent"
      />
      {problem && <FieldProblem>{problemText(problem)}</FieldProblem>}
      {wrongTemplates.map(({ offset, message }) => (
        <FieldProblem key={offset}>
          <EngineText text={message} />
        </FieldProblem>
      ))}
    </div>
  );
}
