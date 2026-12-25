import { Tabs as Base } from "@base-ui/react/tabs";
import type { ReactNode } from "react";

interface TabsProps<Value extends string> {
  label: string;
  value: Value;
  tabs: readonly { value: NoInfer<Value>; label: string; count?: number }[];
  onChange(value: NoInfer<Value>): void;
  children: ReactNode;
}

export function Tabs<Value extends string>({
  label,
  value,
  tabs,
  onChange,
  children,
}: TabsProps<Value>) {
  return (
    <Base.Root
      value={value}
      onValueChange={(next) => onChange(next as Value)}
      className="flex min-w-0 flex-col"
    >
      <Base.List
        aria-label={label}
        activateOnFocus
        className="flex gap-1 border-line border-b"
      >
        {tabs.map((tab) => (
          <Base.Tab
            key={tab.value}
            value={tab.value}
            className="-mb-px inline-flex min-h-8 items-center gap-1.5 border-transparent border-b-2 px-2.5 text-soft hover:text-ink aria-selected:border-accent aria-selected:font-semibold aria-selected:text-accent-ink"
          >
            {tab.label}
            {tab.count ? (
              <span className="rounded-full bg-accent-soft px-1.5 text-[11px] text-accent-ink leading-[16px]">
                {tab.count}
              </span>
            ) : null}
          </Base.Tab>
        ))}
      </Base.List>
      <Base.Panel
        value={value}
        className="flex min-w-0 flex-col gap-2.5 pt-2.5"
      >
        {children}
      </Base.Panel>
    </Base.Root>
  );
}
