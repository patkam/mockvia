import { Menu, X } from "lucide-react";
import { useState } from "react";
import { repository } from "./addresses";
import { homeOf, languages, nameOf, useSite } from "./language";
import {
  changelogPage,
  docsPage,
  downloadPage,
  type Page,
  pathOf,
} from "./page";
import { ThemeSwitch } from "./theme-switch";

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="6" fill="#c2410c" />
      <path
        d="M9 10h3c5 0 3 12 8 12h3M9 22h3c1.6 0 2.5-1.2 3-2.8"
        fill="none"
        stroke="#ffd9b8"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="8" cy="10" r="3" fill="#fff" />
      <circle cx="8" cy="22" r="3" fill="#ffd9b8" />
      <circle cx="24" cy="22" r="3.6" fill="#fff" />
    </svg>
  );
}

function LanguageSwitch({ page }: { page: Page }) {
  const { language, text } = useSite();
  return (
    <nav
      aria-label={text.nav.language}
      className="flex shrink-0 overflow-hidden rounded border border-line"
    >
      {languages.map((option) => (
        <a
          key={option}
          href={pathOf(option, page)}
          hrefLang={option}
          lang={option}
          aria-label={option === "th" ? nameOf.th : `EN ${nameOf.en}`}
          aria-current={option === language ? "true" : undefined}
          className={`flex min-h-9 items-center px-2.5 text-sm ${
            option === language
              ? "bg-ink text-canvas"
              : "text-muted hover:bg-soft"
          }`}
        >
          {option === "th" ? nameOf.th : "EN"}
        </a>
      ))}
    </nav>
  );
}

export function Header({ page }: { page: Page }) {
  const { language, text } = useSite();
  const [isOpen, setOpen] = useState(false);
  const Icon = isOpen ? X : Menu;
  const home = homeOf[language];
  const links = [
    { label: text.nav.home, href: home, kinds: ["home"] },
    {
      label: text.nav.docs,
      href: docsPage(language),
      kinds: ["overview", "manual"],
    },
    {
      label: text.nav.download,
      href: downloadPage(language),
      kinds: ["download"],
    },
    {
      label: text.nav.changelog,
      href: changelogPage(language),
      kinds: ["changelog"],
    },
  ];
  return (
    <header className="sticky top-0 z-20 border-line border-b bg-canvas">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-4 focus:z-30 focus:bg-canvas focus:p-2"
      >
        {text.nav.skip}
      </a>
      <div className="mx-auto flex h-15 max-w-300 items-center gap-2 px-5">
        <a
          href={home}
          aria-label={text.nav.homeLabel}
          className="flex items-center gap-2 font-semibold text-lg sm:mr-3"
        >
          <Logo />
          Mockvia
        </a>
        <nav
          id="site-menu"
          aria-label={text.nav.label}
          className={`flex-1 gap-0.5 md:flex ${
            isOpen
              ? "absolute inset-x-0 top-15 flex flex-col border-line border-b bg-canvas px-3 py-2 md:static md:flex-row md:border-0 md:p-0"
              : "hidden"
          }`}
        >
          {links.map(({ label, href, kinds }) => {
            const isCurrent = kinds.includes(page.kind);
            return (
              <a
                key={href}
                href={href}
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`rounded px-3 py-2.5 text-[15px] hover:bg-soft md:py-2 ${
                  isCurrent ? "font-medium text-accent" : ""
                }`}
              >
                {label}
              </a>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <a
            href={repository}
            className="hidden rounded px-3 py-2 text-[15px] hover:bg-soft sm:block"
          >
            GitHub
          </a>
          <ThemeSwitch />
          <LanguageSwitch page={page} />
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls="site-menu"
            aria-label={text.nav.menu}
            onClick={() => setOpen(!isOpen)}
            className="flex size-11 items-center justify-center rounded hover:bg-soft md:hidden"
          >
            <Icon size={21} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
