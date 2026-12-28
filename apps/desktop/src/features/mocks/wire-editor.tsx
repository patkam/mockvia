import {
  BaseEdge,
  type Connection,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
  Handle,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import { Check, GripVertical, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Chip } from "../../components/ui/chip.js";
import { classNames } from "../../components/ui/class-names.js";
import { StatusChip } from "../../components/ui/status-chip.js";
import type { MatcherDraft, ResponseDraft } from "../../model/draft.js";
import {
  endsOf,
  type FlowProps,
  isDefaultChosen,
  isResponseUsed,
  type MatcherWarning,
  type TryState,
  timesUsed,
  tryStateOf,
  type WireSource,
  warningOf,
} from "./flow-parts.js";
import { useResponseName, useStatusOf } from "./response-name.js";
import { useSentence } from "./sentence.js";

const rowHeight = 62;
const nodeHeight = 50;
const top = 10;
const widest = 300;
const wireRoom = 100;
const edgeRoom = 8;

type MatcherNode = Node<
  {
    matcher: MatcherDraft;
    order: number;
    tried: TryState;
    warning: MatcherWarning | undefined;
    selected: boolean;
    onSelect(): void;
  },
  "matcher"
>;
type DefaultNode = Node<
  { title: string; help: string; warned: boolean; chosen: boolean },
  "fallback"
>;
type ResponseNode = Node<
  {
    response: ResponseDraft;
    chosen: boolean;
    used: boolean;
    selected: boolean;
    onSelect(): void;
  },
  "response"
>;
type Wire = Edge<
  {
    chosen: boolean;
    label: string;
    times: number | undefined;
    onRemove(): void;
  },
  "wire"
>;

const box =
  "relative flex h-full w-full items-center gap-1.5 rounded border bg-surface px-2 text-left";
const plug =
  "!size-3.5 !rounded-full !border-2 !border-surface !bg-control hover:!bg-accent";

function lookOf(selected: boolean, chosen: boolean, warned = false): string {
  if (chosen)
    return "border-accent bg-accent-soft shadow-[0_0_0_1px_var(--color-accent)]";
  if (selected) return "border-ink shadow-[0_0_0_1px_var(--color-ink)]";
  return warned ? "border-warning-line bg-warning-soft" : "border-control";
}

function Out() {
  return <Handle type="source" position={Position.Right} className={plug} />;
}

function MatcherBox({ data }: NodeProps<MatcherNode>) {
  const { t } = useTranslation("flow");
  const { matcher, order, tried, warning, selected, onSelect } = data;
  const conditions = useSentence()(matcher);
  return (
    <div
      className={classNames(
        box,
        lookOf(selected, tried === "matched", warning !== undefined),
      )}
    >
      <span
        title={t("dragHint")}
        className="grip -ml-1 cursor-grab text-muted active:cursor-grabbing"
      >
        <GripVertical size={14} aria-hidden />
      </span>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className="nodrag min-w-0 flex-1 self-stretch text-left"
      >
        <span className="flex items-center gap-1.5">
          <span className="text-muted text-xs">{order}</span>
          <span className="truncate font-semibold">{matcher.id}</span>
          {tried === "matched" && (
            <Check
              size={13}
              aria-label={t("matched")}
              className="text-accent"
            />
          )}
          {tried === "missed" && (
            <X size={13} aria-label={t("missed")} className="text-muted" />
          )}
        </span>
        <span
          title={conditions}
          className={classNames(
            "block truncate text-[11px]",
            warning ? "text-warning" : "text-muted",
          )}
        >
          {warning ? (
            <>
              <TriangleAlert size={11} aria-hidden className="mr-1 inline" />
              {t(warning)}
            </>
          ) : (
            conditions
          )}
        </span>
      </button>
      <Out />
    </div>
  );
}

function DefaultBox({ data }: NodeProps<DefaultNode>) {
  const { title, help, warned, chosen } = data;
  return (
    <div
      className={classNames(
        box,
        "border-dashed",
        lookOf(false, chosen, warned),
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span title={help} className="block truncate text-[11px] text-muted">
          {help}
        </span>
      </span>
      <Out />
    </div>
  );
}

function ResponseBox({ data }: NodeProps<ResponseNode>) {
  const { t } = useTranslation("flow");
  const nameOf = useResponseName();
  const statusOf = useStatusOf();
  const { response, chosen, used, selected, onSelect } = data;
  return (
    <div className={classNames(box, "pl-3.5", lookOf(selected, chosen))}>
      <Handle type="target" position={Position.Left} className={plug} />
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className="pointer-events-auto min-w-0 flex-1 self-stretch text-left"
      >
        <span className="flex items-center gap-1.5">
          <StatusChip status={statusOf(response)} />{" "}
          <span className="truncate font-semibold">{nameOf(response)}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted">
          <span className="truncate font-mono">{response.id}</span>
          {!used && <Chip>{t("unused")}</Chip>}
          {response.fault !== "none" && (
            <Chip tone="failed">{response.fault}</Chip>
          )}
          {response.delayMs !== "" && response.delayMs !== "0" && (
            <Chip>{t("delay", { ms: response.delayMs })}</Chip>
          )}
        </span>
      </button>
    </div>
  );
}

function WireLine({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<Wire>) {
  const { t } = useTranslation("flow");
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  const chosen = data?.chosen === true;
  const times = data?.times;
  return (
    <>
      <BaseEdge
        path={path}
        style={{
          stroke: chosen ? "var(--color-accent)" : "var(--color-control)",
          strokeWidth: chosen ? 3 : 1.6,
          ...(times === 0 && { strokeDasharray: "5 4" }),
        }}
      />
      <EdgeLabelRenderer>
        {times !== undefined && times > 0 && (
          <span
            title={t("timesUsed", { count: times })}
            style={{
              zIndex: 1,
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            className="absolute rounded-full border border-control bg-surface px-1.5 text-[11px] text-soft tabular-nums"
          >
            {times}
          </span>
        )}
        <button
          type="button"
          aria-label={data?.label}
          title={data?.label}
          onClick={data?.onRemove}
          style={{
            zIndex: 2,
            transform: `translate(-50%, -50%) translate(${sourceX + 20}px, ${sourceY}px)`,
          }}
          className="nodrag nopan pointer-events-auto absolute flex size-4 items-center justify-center rounded-full border border-control bg-surface text-muted hover:border-failed hover:text-failed"
        >
          <X size={10} aria-hidden />
        </button>
      </EdgeLabelRenderer>
    </>
  );
}

const silent = {
  "node.a11yDescription.default": "",
  "node.a11yDescription.keyboardDisabled": "",
  "edge.a11yDescription.default": "",
};

const nodeTypes = {
  matcher: MatcherBox,
  fallback: DefaultBox,
  response: ResponseBox,
};
const edgeTypes = { wire: WireLine };

const matcherId = (key: number) => `matcher:${key}`;
const responseId = (key: number) => `response:${key}`;
const keyIn = (id: string) => Number(id.split(":")[1]);

const sourceIn = (id: string): WireSource =>
  id === "default" || id === "connect" ? id : keyIn(id);

export const wireOf = ({ source, target }: Connection) => ({
  matcher: sourceIn(source),
  response: keyIn(target),
});

export const orderAt = (y: number, count: number) =>
  Math.max(0, Math.min(count - 1, Math.round((y - top) / rowHeight)));

function useWidth() {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(710);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(holder.current as HTMLDivElement);
    return () => observer.disconnect();
  }, []);
  return { holder, width };
}

export function WireEditor({
  draft,
  reply,
  selection,
  coverage,
  onSelect,
  onWire,
  onMove,
}: FlowProps) {
  const { t } = useTranslation("flow");
  const { holder, width } = useWidth();
  const [dragged, setDragged] = useState<{ id: string; y: number }>();
  const { matchers, responses } = draft;
  const ends = endsOf(draft);
  const nodeWidth = Math.min(
    widest,
    Math.max(150, (width - wireRoom - 2 * edgeRoom) / 2),
  );
  const farSide = Math.max(nodeWidth + wireRoom, width - nodeWidth - edgeRoom);
  const rows = Math.max(matchers.length + ends.length, responses.length);
  const box = { width: nodeWidth, height: nodeHeight };
  const size = { ...box, measured: box };
  const outHandle = {
    type: "source" as const,
    position: Position.Right,
    x: nodeWidth - 7,
    y: nodeHeight / 2 - 7,
    width: 14,
    height: 14,
  };
  const chosenResponse = reply?.match.response;
  const isSelected = (type: "matcher" | "response", key: number) =>
    selection?.type === type && selection.key === key;

  const nodes: (MatcherNode | DefaultNode | ResponseNode)[] = [
    ...matchers.map((matcher, index): MatcherNode => {
      const id = matcherId(matcher.key);
      return {
        id,
        type: "matcher",
        ...size,
        position: {
          x: edgeRoom,
          y: dragged?.id === id ? dragged.y : top + index * rowHeight,
        },
        zIndex: dragged?.id === id ? 5 : 0,
        handles: [outHandle],
        dragHandle: ".grip",
        data: {
          matcher,
          order: index + 1,
          tried: tryStateOf(reply, matcher),
          warning: warningOf(matcher),
          selected: isSelected("matcher", matcher.key),
          onSelect: () => onSelect({ type: "matcher", key: matcher.key }),
        },
      };
    }),
    ...ends.map(
      ({ source, title, wired, unwired, response }, index): DefaultNode => ({
        id: source,
        type: "fallback",
        ...size,
        position: {
          x: edgeRoom,
          y: top + (matchers.length + index) * rowHeight,
        },
        handles: [outHandle],
        draggable: false,
        data: {
          title: t(title),
          help: t(response === undefined ? unwired : wired),
          warned: response === undefined && !draft.websocket,
          chosen: isDefaultChosen(reply, source),
        },
      }),
    ),
    ...responses.map(
      (response, index): ResponseNode => ({
        id: responseId(response.key),
        type: "response",
        ...size,
        position: { x: farSide, y: top + index * rowHeight },
        handles: [
          { ...outHandle, type: "target", position: Position.Left, x: -7 },
        ],
        draggable: false,
        data: {
          response,
          chosen: chosenResponse === response.id,
          used: isResponseUsed(draft, response.key),
          selected: isSelected("response", response.key),
          onSelect: () => onSelect({ type: "response", key: response.key }),
        },
      }),
    ),
  ];

  const wire = (
    source: string,
    response: number,
    matcher: string | null,
    name: string,
    chosen: boolean,
  ): Wire => ({
    id: source,
    type: "wire",
    source,
    target: responseId(response),
    zIndex: chosen ? 1 : 0,
    data: {
      chosen,
      label: t("removeWire", { name }),
      times: timesUsed(
        coverage,
        matcher,
        responses.find(({ key }) => key === response)?.id,
        source === "connect",
      ),
      onRemove: () => onWire(sourceIn(source), undefined),
    },
  });
  const edges = [
    ...matchers.flatMap((matcher) =>
      matcher.response === undefined
        ? []
        : [
            wire(
              matcherId(matcher.key),
              matcher.response,
              matcher.id,
              matcher.id,
              tryStateOf(reply, matcher) === "matched",
            ),
          ],
    ),
    ...ends.flatMap(({ source, title, response }) =>
      response === undefined
        ? []
        : [
            wire(
              source,
              response,
              null,
              t(title),
              isDefaultChosen(reply, source),
            ),
          ],
    ),
  ];

  return (
    <section
      ref={holder}
      aria-label={t("wires")}
      style={{ height: top + rows * rowHeight }}
      className="w-full overflow-x-auto rounded border border-line bg-faint"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        panOnDrag={false}
        panOnScroll={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
        autoPanOnNodeDrag={false}
        autoPanOnConnect={false}
        disableKeyboardA11y
        ariaLabelConfig={silent}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        attributionPosition="bottom-center"
        connectionRadius={40}
        connectionLineStyle={{ stroke: "var(--color-accent)", strokeWidth: 2 }}
        onConnect={(connection) => {
          const { matcher, response } = wireOf(connection);
          onWire(matcher, response);
        }}
        onNodeDrag={(_, { id, position }) => setDragged({ id, y: position.y })}
        onNodeDragStop={(_, { id, position }) => {
          setDragged(undefined);
          const from = matchers.findIndex(({ key }) => matcherId(key) === id);
          const to = orderAt(position.y, matchers.length);
          if (from !== to) onMove(from, to);
        }}
      />
    </section>
  );
}
