import { type ReactNode, useId, useState } from "react";
import { useSite } from "./language";
import {
  type Answer,
  answerTo,
  defaultResponse,
  type Login,
  matchers,
  type ResponseId,
  responseIds,
  statusOf,
} from "./login-mock";

const tones: Record<ResponseId, string> = {
  ok: "bg-passed-soft text-passed",
  unauthorized: "bg-warning-soft text-warning",
  "server-down": "bg-failed-soft text-failed",
};
const centerOf = (row: number) => 50 + row * 100;
const curve = (from: number, to: number) =>
  `M0 ${centerOf(from)}C50 ${centerOf(from)} 50 ${centerOf(to)} 100 ${centerOf(to)}`;

interface WiresProps {
  idle: [from: number, to: number][];
  active: [from: number, to: number];
  className: string;
}

function Wires({ idle, active, className }: WiresProps) {
  const path = curve(...active);
  return (
    <svg
      viewBox="0 0 100 300"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`h-full w-full fill-none stroke-wire ${className}`}
    >
      {idle.map(([from, to]) => (
        <path
          key={`${from}-${to}`}
          d={curve(from, to)}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          opacity="0.55"
        />
      ))}
      <path
        key={path}
        data-testid="active-wire"
        d={path}
        strokeWidth="6"
        vectorEffect="non-scaling-stroke"
        className="stroke-white motion-safe:animate-draw"
      />
    </svg>
  );
}

function Status({ response }: { response: ResponseId }) {
  return (
    <span
      className={`rounded px-2 py-0.5 font-medium text-[15px] ${tones[response]}`}
    >
      {statusOf[response]}
    </span>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function Field({ label, value, onChange }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-[15px] text-muted">
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={24}
        className="mt-1 block h-11 w-full rounded-md border border-control bg-surface px-3 text-ink"
      />
    </div>
  );
}

function AppUnderTest({
  login,
  answer,
  onChange,
}: {
  login: Login;
  answer: Answer;
  onChange: (login: Login) => void;
}) {
  const { text } = useSite();
  return (
    <div className="relative z-1 flex flex-col gap-3 self-center rounded-lg bg-surface p-5 text-ink">
      <p className="font-semibold">{text.demo.app}</p>
      <Field
        label={text.demo.username}
        value={login.username}
        onChange={(username) => onChange({ ...login, username })}
      />
      <Field
        label={text.demo.password}
        value={login.password}
        onChange={(password) => onChange({ ...login, password })}
      />
      <p
        role="status"
        className={`mt-1 flex min-h-13 items-center break-words rounded-md px-3 py-2 font-medium text-[15px] leading-snug ${tones[answer.response]}`}
      >
        <span className="min-w-0">{answer.message}</span>
      </p>
    </div>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="relative z-1 min-w-0">
      <p className="absolute bottom-full pb-1 font-medium text-white">
        {title}
      </p>
      <div className="grid h-full grid-rows-3">{children}</div>
    </div>
  );
}

function MatcherBox({
  name,
  detail,
  isActive,
  isDefault,
}: {
  name: string;
  detail: string;
  isActive: boolean;
  isDefault: boolean;
}) {
  const look = isActive
    ? "border-white bg-surface text-ink"
    : `border-wire bg-field text-white ${isDefault ? "border-dashed" : ""}`;
  return (
    <div className="flex items-center py-2">
      <div
        aria-current={isActive || undefined}
        className={`flex h-full w-full min-w-0 flex-col justify-center rounded-lg border-2 px-3 leading-snug sm:px-4 ${look}`}
      >
        <p className="font-semibold">{name}</p>
        <p className="text-[14px]">{detail}</p>
      </div>
    </div>
  );
}

export function Demo() {
  const { text } = useSite();
  const [login, setLogin] = useState<Login>({
    username: "user",
    password: "1234",
  });
  const [forced, setForced] = useState<ResponseId>();
  const answer = answerTo(login, text.demo.messages, forced);
  const chosen = forced ? undefined : answer.matcher;
  const responseRow = responseIds.indexOf(answer.response);
  const rows = [...matchers.keys(), matchers.length];
  const wires = [
    ...matchers.map(({ response }) => response),
    defaultResponse,
  ].map((response, row): [number, number] => [
    row,
    responseIds.indexOf(response),
  ]);

  return (
    <section aria-label={text.demo.label}>
      <div className="grid gap-x-0 gap-y-14 lg:grid-cols-[300px_1fr] lg:pt-8">
        <AppUnderTest login={login} answer={answer} onChange={setLogin} />
        <div className="grid h-90 grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_110px_minmax(0,1fr)] lg:grid-cols-[110px_minmax(0,1fr)_130px_minmax(0,1fr)]">
          <Wires
            idle={rows.map((row) => [1, row])}
            active={[1, chosen ?? responseRow]}
            className="hidden lg:block"
          />
          <Column title={text.demo.matchers}>
            {matchers.map(({ id, fields }, row) => (
              <MatcherBox
                key={id}
                name={id}
                detail={`password = ${fields.password}`}
                isActive={chosen === row}
                isDefault={false}
              />
            ))}
            <MatcherBox
              name="Default"
              detail={text.demo.default}
              isActive={chosen === matchers.length}
              isDefault
            />
          </Column>
          <Wires
            idle={wires}
            active={[chosen ?? responseRow, responseRow]}
            className=""
          />
          <Column title={text.demo.responses}>
            {responseIds.map((id) => (
              <div key={id} className="flex items-center py-2">
                <button
                  type="button"
                  aria-pressed={forced === id}
                  onClick={() => setForced(forced === id ? undefined : id)}
                  className={`flex h-full w-full min-w-0 flex-col items-start justify-center gap-1 rounded-lg border-2 px-3 text-left leading-snug hover:border-white sm:px-4 ${
                    answer.response === id
                      ? "border-white bg-surface text-ink"
                      : "border-wire bg-field text-white"
                  }`}
                >
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                    <Status response={id} />
                    {id}
                  </span>
                  <span className="text-[14px]">
                    {forced === id ? text.demo.forced : text.demo.force}
                  </span>
                </button>
              </div>
            ))}
          </Column>
        </div>
      </div>
      <p className="mt-6 text-white">{text.demo.hint}</p>
    </section>
  );
}
