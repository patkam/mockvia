import type { ResourceCollection, StateItem } from "@mockvia/schema";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useProject } from "../../app/project.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Input } from "../../components/ui/input.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import { cellText, fieldsOf } from "../../model/resources.js";
import { ItemDialog } from "./item-dialog.js";

const pageSize = 50;
const mostFields = 5;

interface DataProps {
  collection: ResourceCollection;
  items: readonly StateItem[];
}

interface Edited {
  title: string;
  item: StateItem;
  at: number;
}

export function DataTable({ collection, items }: DataProps) {
  const { t } = useTranslation(["resources", "common"]);
  const { path } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const [wanted, setWanted] = useState("");
  const [most, setMost] = useState(pageSize);
  const [edited, setEdited] = useState<Edited>();
  const { store, name, isSingle } = collection;
  const write = (next: readonly StateItem[]) =>
    call("state.write", { path, name: store, items: next as never });
  const text = wanted.trim().toLowerCase();
  const found = items
    .map((item, at) => ({ item, at }))
    .filter(({ item }) => JSON.stringify(item).toLowerCase().includes(text));
  const shown = found.slice(0, most);
  const fields = isSingle ? Object.keys(items[0] ?? {}) : fieldsOf(items);
  const columns = fields.slice(0, mostFields);
  const left = fields.length - columns.length;
  const edit = (item: StateItem, at: number) =>
    setEdited({
      title: isSingle
        ? t("editSingle")
        : t("editItem", { id: cellText(item.id) }),
      item,
      at,
    });
  const add = () => {
    const [{ id: _id, ...sample } = {}] = items;
    const last = Math.max(0, ...items.map(({ id }) => Number(id) || 0));
    const empty = Object.fromEntries(
      Object.entries(sample).map(([field, value]) => [
        field,
        typeof value === "string" ? "" : value,
      ]),
    );
    setEdited({
      title: t("addItem"),
      item: { id: last + 1, ...empty },
      at: items.length,
    });
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{t("data")}</h3>
        <span className="flex-1" />
        {!isSingle && (
          <>
            <Input
              type="search"
              aria-label={t("common:search")}
              placeholder={t("common:search")}
              className="max-w-[200px]"
              value={wanted}
              onChange={({ target }) => setWanted(target.value)}
            />
            <Button size="small" onClick={add}>
              <Plus size={13} aria-hidden />
              {t("addItem")}
            </Button>
          </>
        )}
      </div>
      {found.length === 0 ? (
        <p className="text-soft">{t(text ? "notFound" : "noItems")}</p>
      ) : (
        <Table aria-label={t("dataOf", { name })}>
          <thead>
            <tr>
              {columns.map((field) => (
                <HeadCell
                  key={field}
                  className={field === "id" ? "w-[90px]" : undefined}
                >
                  <span className="font-mono">{field}</span>
                </HeadCell>
              ))}
              <HeadCell className="w-[120px]">
                {left > 0 ? t("moreFields", { count: left }) : t("actions")}
              </HeadCell>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ item, at }) => (
              <tr key={isSingle ? name : cellText(item.id)}>
                {columns.map((field) => (
                  <Cell
                    key={field}
                    title={cellText(item[field])}
                    className="select-text truncate font-mono text-xs"
                  >
                    {cellText(item[field])}
                  </Cell>
                ))}
                <Cell>
                  <span className="flex gap-1">
                    <Button
                      size="small"
                      aria-label={
                        isSingle
                          ? t("editSingle")
                          : t("editItem", { id: cellText(item.id) })
                      }
                      onClick={() => edit(item, at)}
                    >
                      <Pencil size={13} aria-hidden />
                    </Button>
                    {!isSingle && (
                      <Button
                        size="small"
                        look="danger"
                        aria-label={t("deleteItem", { id: cellText(item.id) })}
                        onClick={() =>
                          attempt(() =>
                            write(items.filter((_, index) => index !== at)),
                          )
                        }
                      >
                        <Trash2 size={13} aria-hidden />
                      </Button>
                    )}
                  </span>
                </Cell>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {found.length > shown.length && (
        <p className="flex items-center gap-2 text-muted text-xs">
          {t("showing", { shown: shown.length, count: found.length })}
          <LinkButton onClick={() => setMost(most + pageSize)}>
            {t("showMore")}
          </LinkButton>
        </p>
      )}
      {edited && (
        <ItemDialog
          title={edited.title}
          item={edited.item}
          onSave={(item) =>
            write([
              ...items.slice(0, edited.at),
              item,
              ...items.slice(edited.at + 1),
            ])
          }
          onClose={() => setEdited(undefined)}
        />
      )}
    </div>
  );
}
