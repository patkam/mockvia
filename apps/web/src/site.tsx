import {
  docsPage,
  example,
  installers,
  probevia,
  releasePage,
  repository,
} from "./addresses";
import { Demo } from "./demo";
import {
  homeOf,
  type Language,
  LanguageContext,
  nameOf,
  useSite,
} from "./language";
import release from "./release.json";

const width = "mx-auto w-full max-w-300 px-5";
const link =
  "font-medium text-accent underline decoration-1 underline-offset-4 hover:decoration-2";
const jobs = [
  { name: "presets", height: 363 },
  { name: "log", height: 482 },
  { name: "record", height: 956 },
] as const;
const installerNames = ["msi", "arm", "intel"] as const;

function Logo() {
  return (
    <svg width="34" height="34" viewBox="3 5 26 22" aria-hidden="true">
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

function Header() {
  const { language, text } = useSite();
  const other: Language = language === "th" ? "en" : "th";
  const item =
    "inline-flex min-h-11 items-center px-2 underline-offset-4 hover:underline sm:px-3";
  return (
    <header
      className={`${width} flex flex-wrap items-center justify-between gap-x-4 py-4`}
    >
      <a
        href="#content"
        className="sr-only bg-white p-3 text-black focus:not-sr-only focus:absolute focus:top-2 focus:z-2"
      >
        {text.nav.skip}
      </a>
      <a
        href={homeOf[language]}
        className="inline-flex min-h-11 items-center gap-2.5 font-semibold text-xl"
      >
        <Logo />
        Mockvia
      </a>
      <nav
        aria-label={text.nav.label}
        className="-mx-2 flex flex-wrap items-center text-base"
      >
        <a href="#download" className={item}>
          {text.nav.download}
        </a>
        <a href={docsPage(language)} className={item}>
          {text.nav.docs}
        </a>
        <a href={repository} className={`${item} max-sm:hidden`}>
          GitHub
        </a>
        <a href={homeOf[other]} hrefLang={other} lang={other} className={item}>
          {nameOf[other]}
        </a>
      </nav>
    </header>
  );
}

function Hero() {
  const { language, text } = useSite();
  return (
    <div className={`${width} pt-8 pb-14 lg:pt-12 lg:pb-16`}>
      <div className="grid items-end gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <h1 className="text-[36px] sm:text-[52px]">
          {text.hero.heading.map((phrase) => (
            <span key={phrase} className="inline-block">
              {phrase}&nbsp;
            </span>
          ))}
        </h1>
        <div>
          <p className="text-lg">{text.hero.lead}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
            <a
              href="#download"
              className="inline-flex min-h-12 items-center rounded-md bg-white px-5 font-semibold text-[#9c3a06] hover:bg-wire"
            >
              {text.hero.download}
            </a>
            <a
              href={docsPage(language, "quick-start")}
              className="inline-flex min-h-12 items-center font-medium underline underline-offset-4"
            >
              {text.hero.start}
            </a>
          </div>
          <p className="mt-3 text-[15px]">{text.hero.note}</p>
        </div>
      </div>
      <div className="mt-10 lg:mt-12">
        <Demo />
      </div>
    </div>
  );
}

function Jobs() {
  const { language, text } = useSite();
  return (
    <section className={`${width} py-18 lg:py-24`}>
      <h2 className="max-w-[24em] text-[30px] sm:text-[38px]">
        {text.jobs.heading}
      </h2>
      <div className="mt-12 grid gap-16">
        {jobs.map(({ name, height }) => {
          const picture = `/screens/${name}-${language}.webp`;
          return (
            <div
              key={name}
              className="grid items-start gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
            >
              <div>
                <h3 className="text-2xl">{text.jobs[name].title}</h3>
                <p className="mt-3 text-muted">{text.jobs[name].text}</p>
              </div>
              <a href={picture} title={text.jobs.open}>
                <img
                  src={picture}
                  alt={text.jobs[name].image}
                  width={1600}
                  height={height}
                  loading="lazy"
                  className="h-auto w-full rounded-lg border border-line"
                />
              </a>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function More() {
  const { language, text } = useSite();
  return (
    <section className={`${width} pb-18 lg:pb-24`}>
      <h2 className="text-[30px] sm:text-[38px]">{text.more.heading}</h2>
      <div className="mt-8 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
        {text.more.items.map(({ title, text: detail, link: label, page }) => (
          <div key={title}>
            <h3 className="text-xl">{title}</h3>
            <p className="mt-2 text-muted">{detail}</p>
            <a
              href={docsPage(language, page)}
              className={`${link} inline-block py-2`}
            >
              {label}
            </a>
          </div>
        ))}
      </div>
    </section>
  );
}

function Download() {
  const { language, text } = useSite();
  const { download } = text;
  return (
    <section id="download" className="bg-peach">
      <div
        className={`${width} grid gap-x-16 gap-y-10 py-16 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:py-20`}
      >
        <div>
          <h2 className="text-[30px] sm:text-[38px]">
            {download.heading.replace("{version}", release.version)}
          </h2>
          <p className="mt-3">{download.lead}</p>
          <ul className="mt-6 grid gap-3">
            {installerNames.map((name) => (
              <li key={name}>
                <a
                  href={installers[name]}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 rounded-lg bg-field px-5 py-4 text-white hover:underline"
                >
                  <span className="font-semibold text-xl">
                    {download.files[name].name}
                  </span>
                  <span className="text-[15px]">
                    {download.files[name].detail},{" "}
                    {download.size.replace(
                      "{megabytes}",
                      String(release.megabytes[name]),
                    )}
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex flex-wrap gap-x-6">
            <a href={example} className={`${link} py-2`}>
              {download.example}
            </a>
            <a href={releasePage} className={`${link} py-2`}>
              {download.all}
            </a>
          </p>
        </div>
        <div className="lg:pt-2">
          <h3 className="text-xl">{download.warnHeading}</h3>
          <p className="mt-3">{download.warnText}</p>
          <ul className="mt-3 grid list-disc gap-2 pl-5">
            <li>{download.warnWindows}</li>
            <li>{download.warnMac}</li>
          </ul>
          <a
            href={docsPage(language, "install")}
            className={`${link} mt-2 inline-block py-2`}
          >
            {download.steps}
          </a>
        </div>
      </div>
    </section>
  );
}

function Docs() {
  const { language, text } = useSite();
  return (
    <section
      className={`${width} grid gap-x-16 gap-y-8 py-18 lg:grid-cols-2 lg:py-24`}
    >
      <div>
        <h2 className="text-[30px] sm:text-[38px]">{text.docs.heading}</h2>
        <p className="mt-3 text-muted">{text.docs.lead}</p>
        <a
          href={docsPage(language, "quick-start")}
          className="mt-6 inline-flex min-h-12 items-center rounded-md bg-field px-5 font-semibold text-white hover:underline"
        >
          {text.docs.start}
        </a>
      </div>
      <ul className="grid content-start gap-x-8 sm:grid-cols-2">
        {text.docs.links.map(({ label, page }) => (
          <li key={page}>
            <a
              href={docsPage(language, page)}
              className={`${link} inline-block py-2.5`}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Footer() {
  const { text } = useSite();
  const links = [
    [text.footer.source, repository],
    [text.footer.issues, `${repository}/issues`],
    [text.footer.probevia, probevia],
  ];
  return (
    <footer className="bg-field text-white">
      <div
        className={`${width} flex flex-wrap items-center justify-between gap-x-10 gap-y-3 py-9`}
      >
        <p>{text.footer.about}</p>
        <ul className="flex flex-wrap gap-x-7">
          {links.map(([label, href]) => (
            <li key={href}>
              <a
                href={href}
                className="inline-block py-2 underline underline-offset-4"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}

export function Site({ language }: { language: Language }) {
  return (
    <LanguageContext value={language}>
      <div className="bg-field text-white">
        <Header />
      </div>
      <main id="content">
        <div className="bg-field text-white">
          <Hero />
        </div>
        <Jobs />
        <More />
        <Download />
        <Docs />
      </main>
      <Footer />
    </LanguageContext>
  );
}
