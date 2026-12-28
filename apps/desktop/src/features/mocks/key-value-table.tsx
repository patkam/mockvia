import { Ellipsis } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../../app/failures.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Chip } from "../../components/ui/chip.js";
import { FieldProblem, Input, TextArea } from "../../components/ui/input.js";
import { Menu, MenuItem, MenuLine } from "../../components/ui/menu.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import {
  fromBulk,
  isBlank,
  newRow,
  type Row,
  toBulk,
} from "../../model/rows.js";

type Check = (row: Row) => string | undefined;

interface KeyValueTableProps {
  label: string;
  rows: readonly Row[];
  onChange(rows: Row[]): void;
  conditions?: boolean;
  names?: readonly string[];
  check?: Check;
  above?: ReactNode;
}

function RowMenu({
  row,
  conditions,
  onChange,
  onRemove,
}: {
  row: Row;
  conditions: boolean;
  onChange(change: Partial<Row>): void;
  onRemove(): void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const { kind, ignoreCase, not } = row;
  return (
    <Menu
      align="end"
      trigger={
        <Button
          look="quiet"
          size="small"
          aria-label={t("rowMenu", { name: row.name })}
        >
          <Ellipsis size={14} aria-hidden />
        </Button>
      }
    >
      {conditions && (
        <>
          {kind !== "is" && (
            <MenuItem onClick={() => onChange({ kind: "is" })}>
              {t("kinds.is")}
            </MenuItem>
          )}
          {kind !== "regex" && (
            <MenuItem onClick={() => onChange({ kind: "regex" })}>
              {t("kinds.regex")}
            </MenuItem>
          )}
          {(kind === "is" || kind === "regex") && (
            <MenuItem onClick={() => onChange({ not: !not })}>
              {t(not ? "mustBe" : "mustNotBe")}
            </MenuItem>
          )}
          {kind === "regex" && (
            <MenuItem onClick={() => onChange({ ignoreCase: !ignoreCase })}>
              {t(ignoreCase ? "matchCase" : "ignoreCase")}
            </MenuItem>
          )}
          {kind !== "exists" && (
            <MenuItem onClick={() => onChange({ kind: "exists" })}>
              {t("kinds.exists")}
            </MenuItem>
          )}
          {kind !== "missing" && (
            <MenuItem onClick={() => onChange({ kind: "missing" })}>
              {t("kinds.missing")}
            </MenuItem>
          )}
          <MenuLine />
        </>
      )}
      <MenuItem onClick={onRemove}>{t("common:delete")}</MenuItem>
    </Menu>
  );
}

function RowCells({
  row,
  index,
  isNew,
  conditions,
  listId,
  problem,
  onChange,
  onRemove,
}: {
  row: Row;
  index: number;
  isNew: boolean;
  conditions: boolean;
  listId: string | undefined;
  problem: string | undefined;
  onChange(change: Partial<Row>): void;
  onRemove(): void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const { kind } = row;
  const isFixed = kind === "exists" || kind === "missing";
  const position = index + 1;
  return (
    <tr className={row.on ? undefined : "opacity-60"}>
      <Cell className="px-1.5 py-1 text-center">
        {!isNew && (
          <input
            type="checkbox"
            aria-label={t("rowOn", { name: row.name || position })}
            checked={row.on}
            onChange={({ target }) => onChange({ on: target.checked })}
          />
        )}
      </Cell>
      <Cell className="px-1 py-1 align-top">
        <Input
          aria-label={t("keyOf", { position })}
          placeholder={isNew ? t("key") : undefined}
          className="font-mono"
          list={listId}
          value={row.name}
          onChange={({ target }) => onChange({ name: target.value })}
        />
      </Cell>
      <Cell className="px-1 py-1 align-top">
        {isFixed ? (
          <span className="flex min-h-7 items-center gap-2 px-2 text-soft">
            {t(`kinds.${kind}`)}
          </span>
        ) : (
          <span className="flex items-center gap-1.5">
            {row.not && <Chip tone="warning">{t("isNot")}</Chip>}
            <Input
              aria-label={t("valueOf", { position })}
              placeholder={isNew ? t("common:value") : undefined}
              className="font-mono"
              value={row.value}
              aria-invalid={problem !== undefined}
              onChange={({ target }) => onChange({ value: target.value })}
            />
          </span>
        )}
        {problem !== undefined && (
          <FieldProblem>
            <EngineText text={problem} />
          </FieldProblem>
        )}
      </Cell>
      {conditions && (
        <Cell className="px-1 py-1 text-center">
          <input
            type="checkbox"
            aria-label={t("regexOf", { name: row.name || position })}
            checked={kind === "regex"}
            onChange={({ target }) =>
              onChange({ kind: target.checked ? "regex" : "is" })
            }
          />
          {kind === "regex" && row.ignoreCase && (
            <abbr title={t("ignoreCase")} className="ml-1 text-muted text-xs">
              {"Aa"}
            </abbr>
          )}
        </Cell>
      )}
      <Cell className="px-1 py-1 align-top">
        <Input
          aria-label={t("noteOf", { position })}
          placeholder={isNew ? t("note") : undefined}
          value={row.note}
          onChange={({ target }) => onChange({ note: target.value })}
        />
      </Cell>
      <Cell className="px-0.5 py-1 text-center">
        {!isNew && (
          <RowMenu
            row={row}
            conditions={conditions}
            onChange={onChange}
            onRemove={onRemove}
          />
        )}
      </Cell>
    </tr>
  );
}

export function KeyValueTable({
  label,
  rows,
  onChange,
  conditions = false,
  names,
  check,
  above,
}: KeyValueTableProps) {
  const { t } = useTranslation(["editor", "common"]);
  const id = useId();
  const [blank, setBlank] = useState(newRow);
  const [bulk, setBulk] = useState<string>();
  const listId = names && `${id}-names`;
  const changeRow = (row: Row, change: Partial<Row>) => {
    const next = { ...row, ...change };
    if (row.key === blank.key) {
      onChange([...rows, next]);
      setBlank(newRow());
    } else {
      onChange(rows.map((other) => (other.key === row.key ? next : other)));
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center gap-2">
        {above}
        <span className="flex-1" />
        <LinkButton
          className="text-xs"
          onClick={() => setBulk(bulk === undefined ? toBulk(rows) : undefined)}
        >
          {t(bulk === undefined ? "bulk" : "table")}
        </LinkButton>
      </div>
      {bulk !== undefined ? (
        <TextArea
          aria-label={t("bulkOf", { label })}
          rows={Math.max(5, rows.length + 2)}
          className="font-mono"
          placeholder={"key:value\n//key:value"}
          value={bulk}
          onChange={({ target }) => {
            setBulk(target.value);
            onChange(fromBulk(target.value, rows));
          }}
        />
      ) : (
        <Table aria-label={label}>
          <thead>
            <tr>
              <HeadCell className="w-8">
                <span className="sr-only">{t("use")}</span>
              </HeadCell>
              <HeadCell>{t("key")}</HeadCell>
              <HeadCell>{t("common:value")}</HeadCell>
              {conditions && (
                <HeadCell className="w-[62px] text-center">
                  {t("regex")}
                </HeadCell>
              )}
              <HeadCell>{t("note")}</HeadCell>
              <HeadCell className="w-10">
                <span className="sr-only">{t("common:more")}</span>
              </HeadCell>
            </tr>
          </thead>
          <tbody>
            {[...rows, blank].map((row, index) => (
              <RowCells
                key={row.key}
                row={row}
                index={index}
                isNew={row === blank}
                conditions={conditions}
                listId={listId}
                problem={isBlank(row) ? undefined : check?.(row)}
                onChange={(change) => changeRow(row, change)}
                onRemove={() =>
                  onChange(rows.filter(({ key }) => key !== row.key))
                }
              />
            ))}
          </tbody>
        </Table>
      )}
      {names && (
        <datalist id={listId}>
          {names.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      )}
    </div>
  );
}
