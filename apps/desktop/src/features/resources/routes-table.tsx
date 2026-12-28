import type { ResourceInfo } from "@mockvia/protocol";
import type { MockFile, StateItem } from "@mockvia/schema";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigation } from "../../app/navigation.js";
import { useProject } from "../../app/project.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Chip } from "../../components/ui/chip.js";
import { MethodName } from "../../components/ui/method.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import { isUnsaved, mockDraft } from "../../model/draft.js";
import {
  routeRequest,
  routesOf,
  withErrorMatcher,
} from "../../model/resources.js";
import { useDrafts } from "../mocks/drafts.js";
import { urlText } from "../mocks/mocks-page.js";

export function RoutesTable({
  resource,
  collection,
  items,
}: {
  resource: ResourceInfo;
  collection: string;
  items: readonly StateItem[];
}) {
  const { t } = useTranslation(["resources", "mocks"]);
  const { mocks, generated } = useProject();
  const { open, set } = useDrafts();
  const { go } = useNavigation();
  const openIn = (mock: MockFile, isAdding: boolean) => {
    const kept = open[mock.id];
    const draft = kept && isUnsaved(kept.draft) ? kept.draft : mockDraft(mock);
    const request = routeRequest(mock, items);
    if (isAdding) {
      const next = withErrorMatcher(draft);
      const selection = { type: "matcher", key: next.matcher.key } as const;
      set(mock.id, { draft: next.draft, selection, request });
    } else {
      set(mock.id, { ...kept, draft, request });
    }
    go({ name: "mock", draft: mock.id });
  };
  return (
    <Table aria-label={t("routesOf", { name: collection })}>
      <thead>
        <tr>
          <HeadCell className="w-[82px]">{t("mocks:method")}</HeadCell>
          <HeadCell>{t("routes")}</HeadCell>
          <HeadCell className="w-[130px]">{t("actions")}</HeadCell>
        </tr>
      </thead>
      <tbody>
        {routesOf(resource, collection, mocks).map((mock) => {
          const route = `${mock.method} ${urlText(mock)}`;
          const count = mock.matchers?.length ?? 0;
          const kept = open[mock.id];
          return (
            <tr key={mock.id}>
              <Cell>
                <MethodName method={mock.method} />
              </Cell>
              <Cell>
                <span className="flex flex-wrap items-center gap-1.5">
                  <LinkButton
                    className="font-mono [overflow-wrap:anywhere]"
                    title={t("open")}
                    aria-label={route}
                    onClick={() => openIn(mock, false)}
                  >
                    {urlText(mock)}
                  </LinkButton>
                  {generated[mock.id] === undefined && (
                    <Chip>{t("ownMock")}</Chip>
                  )}
                  {count > 0 && (
                    <Chip tone="accent">{t("matchers", { count })}</Chip>
                  )}
                  {kept && isUnsaved(kept.draft) && (
                    <Chip tone="accent">{t("mocks:unsaved")}</Chip>
                  )}
                </span>
              </Cell>
              <Cell>
                <Button
                  size="small"
                  aria-label={t("addMatcherTo", { route })}
                  onClick={() => openIn(mock, true)}
                >
                  <Plus size={13} aria-hidden />
                  {t("addMatcher")}
                </Button>
              </Cell>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
