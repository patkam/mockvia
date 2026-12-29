import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { repository } from "./addresses";
import { useSite } from "./language";
import {
  docsPage,
  type ManualLink,
  type ManualSection,
  neighboursOf,
  type Page,
} from "./page";
import { Prose } from "./prose";
import { SearchBox } from "./search-box";

type OverviewPage = Extract<Page, { kind: "overview" }>;
type ManualPage = Extract<Page, { kind: "manual" }>;

interface FrameProps {
  menu: ManualSection[];
  current: string;
  children: ReactNode;
}

function PageSelect({ menu, current }: Omit<FrameProps, "children">) {
  const { language, text } = useSite();
  return (
    <div className="relative md:hidden">
      <select
        aria-label={text.manual.pages}
        value={current}
        onChange={(event) =>
          location.assign(docsPage(language, event.target.value))
        }
        className="h-11 w-full appearance-none truncate rounded border border-control bg-canvas pr-10 pl-3 text-base"
      >
        <option value="README">{text.manual.overview}</option>
        {menu.map(({ title, links }) => (
          <optgroup key={title} label={title}>
            {links.map(({ name, label }) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <ChevronDown
        size={18}
        aria-hidden="true"
        className="pointer-events-none absolute top-3 right-3 text-muted"
      />
    </div>
  );
}

function Frame({ menu, current, children }: FrameProps) {
  const { language, text } = useSite();
  return (
    <div className="mx-auto grid max-w-300 gap-x-10 px-5 md:grid-cols-[230px_minmax(0,1fr)]">
      <div className="space-y-2.5 pt-5 md:sticky md:top-15 md:h-[calc(100dvh-60px)] md:pt-7">
        <SearchBox />
        <PageSelect menu={menu} current={current} />
        <nav
          aria-label={text.manual.pages}
          className="hidden h-[calc(100%-54px)] overflow-y-auto pb-8 md:block"
        >
          {menu.map(({ title, links }) => (
            <div key={title} className="mt-4">
              <p className="px-2.5 font-semibold text-[13px] text-muted">
                {title}
              </p>
              <ul className="mt-1">
                {links.map(({ name, label }) => (
                  <li key={name}>
                    <a
                      href={docsPage(language, name)}
                      aria-current={name === current ? "page" : undefined}
                      className={`block rounded px-2.5 py-1.5 text-[14.5px] leading-snug ${
                        name === current
                          ? "bg-peach font-medium text-accent"
                          : "hover:bg-soft"
                      }`}
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <main id="content" className="min-w-0 pt-7 pb-16 md:pt-9">
        {children}
      </main>
    </div>
  );
}

export function Overview({ title, lead, menu }: OverviewPage) {
  const { language } = useSite();
  return (
    <Frame menu={menu} current="README">
      <h1 className="text-[32px] md:text-[38px]">{title}</h1>
      <p className="mt-2 max-w-[42em] text-muted">{lead}</p>
      {menu.map((section) => (
        <section key={section.title} className="mt-9">
          <h2 className="text-2xl">{section.title}</h2>
          <ul className="mt-4 grid border-line border-t sm:grid-cols-2 sm:gap-x-8">
            {section.links.map(({ name, label, description }) => (
              <li key={name} className="border-line border-b">
                <a
                  href={docsPage(language, name)}
                  className="block h-full py-3 hover:bg-soft"
                >
                  <span className="block font-medium text-accent">{label}</span>
                  <span className="block text-[15px] text-muted">
                    {description}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Frame>
  );
}

function Neighbour({ link, isNext }: { link?: ManualLink; isNext?: boolean }) {
  const { language, text } = useSite();
  const { previous, next, overview } = text.manual;
  return (
    <a
      href={docsPage(language, link?.name)}
      rel={isNext ? "next" : "prev"}
      className={`rounded border border-line px-4 py-3 hover:bg-soft ${
        isNext ? "text-right" : ""
      }`}
    >
      <span
        className={`flex items-center gap-1.5 text-muted text-sm ${
          isNext ? "justify-end" : ""
        }`}
      >
        {isNext ? null : <ArrowLeft size={15} aria-hidden="true" />}
        {isNext ? next : previous}
        {isNext ? <ArrowRight size={15} aria-hidden="true" /> : null}
      </span>
      <span className="font-medium">{link?.label ?? overview}</span>
    </a>
  );
}

export function Manual({ name, title, menu, html }: ManualPage) {
  const { language, text } = useSite();
  const { previous, next } = neighboursOf(menu, name);
  return (
    <Frame menu={menu} current={name}>
      <article className="max-w-[47rem]">
        <h1 className="mb-3 text-[28px] md:text-[36px]">{title}</h1>
        <Prose id="manual" html={html} />
      </article>
      <p className="mt-12 text-sm">
        <a
          href={`${repository}/edit/main/docs/${language}/${name}.md`}
          className="text-muted underline underline-offset-3 hover:text-ink"
        >
          {text.manual.edit}
        </a>
      </p>
      <nav
        aria-label={text.manual.neighbours}
        className="mt-5 grid gap-3 border-line border-t pt-5 sm:grid-cols-2"
      >
        <Neighbour {...(previous && { link: previous })} />
        <Neighbour isNext {...(next && { link: next })} />
      </nav>
    </Frame>
  );
}
