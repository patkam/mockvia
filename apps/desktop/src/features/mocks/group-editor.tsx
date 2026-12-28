import { Plus, Trash2, X } from "lucide-react";
import { type RefObject, useRef } from "react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { classNames } from "../../components/ui/class-names.js";
import { FieldProblem, Input } from "../../components/ui/input.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import type { MatcherDraft } from "../../model/draft.js";
import {
  type ConditionDraft,
  type ConditionSource,
  conditionSources,
  type GroupDraft,
  type ItemDraft,
  newCondition,
  newGroup,
  type Operator,
  operatorOf,
  operatorsFor,
  withOperator,
  withSource,
} from "../../model/groups.js";
import { fieldCheck, headerNames, regexCheck } from "./checks.js";
import { useKind } from "./kind-context.js";
import { useSentence } from "./sentence.js";

type FocusKey = RefObject<number | undefined>;

const headerList = "group-header-names";

function ConditionRow({
  item,
  label,
  focusKey,
  onChange,
  onRemove,
}: {
  item: ConditionDraft;
  label: string;
  focusKey: FocusKey;
  onChange(item: ConditionDraft): void;
  onRemove(): void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const isGraphql = useKind() === "graphql";
  const { source, row } = item;
  const operator = operatorOf(row);
  const problem = (source === "body" ? fieldCheck : regexCheck)(row);
  const change = (next: Partial<ConditionDraft["row"]>) =>
    onChange({ ...item, row: { ...row, ...next } });
  const focusWhenNew = (input: HTMLInputElement | null) => {
    if (!input || focusKey.current !== item.key) return;
    focusKey.current = undefined;
    input.focus();
  };
  return (
    <fieldset
      aria-label={label}
      className={classNames(
        "flex min-w-0 flex-1 flex-wrap items-center gap-1.5",
        !row.on && "opacity-60",
      )}
    >
      <input
        type="checkbox"
        aria-label={t("groups.on", { row: label })}
        checked={row.on}
        onChange={({ target }) => change({ on: target.checked })}
      />
      <Select<ConditionSource>
        label={t("groups.source")}
        className="w-[112px]"
        value={source}
        options={conditionSources.map((value) => ({
          value,
          label: t(
            isGraphql && value === "body"
              ? "groups.variable"
              : `groups.sources.${value}`,
          ),
        }))}
        onChange={(next) => onChange(withSource(item, next))}
      />
      {source !== "text" && (
        <Input
          ref={focusWhenNew}
          aria-label={t("key")}
          placeholder={t(
            source !== "body"
              ? "key"
              : isGraphql
                ? "groups.variablePath"
                : "groups.path",
          )}
          className="min-w-[90px] flex-1 font-mono"
          list={source === "header" ? headerList : undefined}
          value={row.name}
          onChange={({ target }) => change({ name: target.value })}
        />
      )}
      <Select<Operator>
        label={t("groups.operator")}
        className="w-[128px]"
        value={operator}
        options={operatorsFor(source).map((value) => ({
          value,
          label: t(`groups.operators.${value}`),
        }))}
        onChange={(next) => onChange(withOperator(item, next))}
      />
      {operator !== "exists" && operator !== "missing" && (
        <Input
          aria-label={t("common:value")}
          placeholder={t("common:value")}
          className="min-w-[90px] flex-1 font-mono"
          value={row.value}
          aria-invalid={problem !== undefined}
          onChange={({ target }) => change({ value: target.value })}
        />
      )}
      {row.kind === "regex" && (
        <Button
          size="small"
          look={row.ignoreCase ? "plain" : "quiet"}
          aria-label={t("ignoreCase")}
          title={t("ignoreCase")}
          aria-pressed={row.ignoreCase}
          onClick={() => change({ ignoreCase: !row.ignoreCase })}
        >
          {"Aa"}
        </Button>
      )}
      <Button
        look="quiet"
        size="small"
        aria-label={t("groups.removeRow", { row: label })}
        onClick={onRemove}
      >
        <X size={14} aria-hidden />
      </Button>
      {row.note !== "" && (
        <span className="w-full pl-6 text-muted text-xs">{row.note}</span>
      )}
      {problem !== undefined && (
        <span className="w-full pl-6">
          <FieldProblem>
            <EngineText text={problem} />
          </FieldProblem>
        </span>
      )}
    </fieldset>
  );
}

function GroupBox({
  group,
  label,
  isInner = false,
  focusKey,
  onChange,
  onRemove,
}: {
  group: GroupDraft;
  label: string;
  isInner?: boolean;
  focusKey: FocusKey;
  onChange(group: GroupDraft): void;
  onRemove(): void;
}) {
  const { t } = useTranslation(["editor", "flow"]);
  const addButton = useRef<HTMLButtonElement>(null);
  const { match, items } = group;
  const add = (item: ItemDraft) => {
    const [first] = item.type === "group" ? item.items : [item];
    focusKey.current = first?.key;
    onChange({ ...group, items: [...items, item] });
  };
  const change = (next: ItemDraft) =>
    onChange({
      ...group,
      items: items.map((item) => (item.key === next.key ? next : item)),
    });
  const remove = (key: number) => {
    onChange({ ...group, items: items.filter((item) => item.key !== key) });
    addButton.current?.focus();
  };
  const lastSource = items.findLast((item) => item.type === "condition");
  return (
    <fieldset
      aria-label={label}
      className={classNames(
        "flex min-w-0 flex-col gap-2 rounded border border-control p-2",
        isInner ? "flex-1 bg-surface" : "bg-faint",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={t("groups.match", { group: label })}
          value={match}
          options={(["all", "any"] as const).map((value) => ({
            value,
            label: t(`groups.matches.${value}`),
          }))}
          onChange={(next) => onChange({ ...group, match: next })}
        />
        <span className="flex-1" />
        <Button
          look="quiet"
          size="small"
          aria-label={t("groups.remove", { group: label })}
          onClick={onRemove}
        >
          <Trash2 size={13} aria-hidden />
        </Button>
      </div>
      {items.map((item, index) => {
        const position = `${label}.${index + 1}`;
        const shared = { focusKey, onRemove: () => remove(item.key) };
        return (
          <div key={item.key} className="flex min-w-0 items-start gap-1.5">
            <span className="w-8 shrink-0 pt-1 text-right text-muted text-xs">
              {index > 0 &&
                t(`flow:sentence.${match === "all" ? "and" : "or"}`)}
            </span>
            {item.type === "group" ? (
              <GroupBox
                {...shared}
                isInner
                group={item}
                label={position}
                onChange={change}
              />
            ) : (
              <ConditionRow
                {...shared}
                item={item}
                label={position}
                onChange={change}
              />
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-1.5 pl-9">
        <Button
          ref={addButton}
          size="small"
          onClick={() => add(newCondition(lastSource?.source))}
        >
          <Plus size={13} aria-hidden />
          {t("groups.addRow")}
        </Button>
        {!isInner && (
          <Button
            size="small"
            onClick={() => add(newGroup(match === "any" ? "all" : "any"))}
          >
            <Plus size={13} aria-hidden />
            {t("groups.addInner")}
          </Button>
        )}
      </div>
    </fieldset>
  );
}

export function GroupEditor({
  matcher,
  onChange,
}: {
  matcher: MatcherDraft;
  onChange(matcher: MatcherDraft): void;
}) {
  const { t } = useTranslation("editor");
  const sentence = useSentence()(matcher);
  const focusKey = useRef<number>(undefined);
  const addButton = useRef<HTMLButtonElement>(null);
  const { groups } = matcher;
  const change = (next: GroupDraft[]) => onChange({ ...matcher, groups: next });
  return (
    <section
      aria-label={t("groups.title")}
      className="flex min-w-0 flex-col gap-2 border-line border-t pt-2.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{t("groups.title")}</h3>
        <span className="min-w-0 flex-1 text-muted text-xs">
          {t("groups.help")}
        </span>
        <Button
          ref={addButton}
          size="small"
          onClick={() => {
            const added = newGroup();
            focusKey.current = added.items[0]?.key;
            change([...groups, added]);
          }}
        >
          <Plus size={13} aria-hidden />
          {t("groups.add")}
        </Button>
      </div>
      {groups.map((group, index) => (
        <GroupBox
          key={group.key}
          group={group}
          label={String(index + 1)}
          focusKey={focusKey}
          onChange={(next) =>
            change(groups.map((other) => (other === group ? next : other)))
          }
          onRemove={() => {
            change(groups.filter((other) => other !== group));
            addButton.current?.focus();
          }}
        />
      ))}
      {sentence !== "" && (
        <p className="select-text text-xs [overflow-wrap:anywhere]">
          <span className="text-muted">{t("groups.sentence")} </span>
          {sentence}
        </p>
      )}
      <datalist id={headerList}>
        {headerNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </section>
  );
}
