import { probevia, repository } from "./addresses";
import { Changelog } from "./changelog";
import { Demo } from "./demo";
import { Manual, Overview } from "./docs";
import { Download } from "./download";
import { Header } from "./header";
import { type Language, LanguageContext, useSite } from "./language";
import { docsPage, downloadPage, type Page } from "./page";
import release from "./release.json";

const width = "mx-auto w-full max-w-300 px-5";
const link =
  "font-medium text-accent underline decoration-1 underline-offset-4 hover:decoration-2";
const jobs = [
  { name: "presets", height: 363 },
  { name: "log", height: 482 },
  { name: "record", height: 956 },
] as const;

function Hero() {
  const { language, text } = useSite();
  return (
    <div className={`${width} pt-10 pb-14 lg:pt-14 lg:pb-16`}>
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
              href={downloadPage(language)}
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
      <div className="mt-8 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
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

function GetIt() {
  const { language, text } = useSite();
  const { getIt } = text;
  return (
    <section id="download" className="bg-peach">
      <div
        className={`${width} flex flex-wrap items-center justify-between gap-x-10 gap-y-6 py-14 lg:py-16`}
      >
        <div>
          <h2 className="text-[30px] sm:text-[38px]">
            {getIt.heading.replace("{version}", release.version)}
          </h2>
          <p className="mt-3">{getIt.lead}</p>
        </div>
        <a
          href={downloadPage(language)}
          className="inline-flex min-h-12 items-center rounded-md bg-field px-5 font-semibold text-white hover:underline"
        >
          {getIt.choose}
        </a>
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

function Home() {
  return (
    <main id="content">
      <div className="bg-field text-white">
        <Hero />
      </div>
      <Jobs />
      <More />
      <GetIt />
      <Docs />
    </main>
  );
}

function Content({ page }: { page: Page }) {
  switch (page.kind) {
    case "home":
      return <Home />;
    case "overview":
      return <Overview {...page} />;
    case "manual":
      return <Manual {...page} />;
    case "download":
      return <Download {...page} />;
    case "changelog":
      return <Changelog {...page} />;
  }
}

export function Site({ language, page }: { language: Language; page: Page }) {
  return (
    <LanguageContext value={language}>
      <Header page={page} />
      <Content page={page} />
      <Footer />
    </LanguageContext>
  );
}
