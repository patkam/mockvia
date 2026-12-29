import { releasePage } from "./addresses";
import { type Language, useSite } from "./language";
import type { Page } from "./page";
import { Prose } from "./prose";

const locales: Record<Language, string> = {
  th: "th-TH-u-ca-gregory",
  en: "en-GB",
};

const showDate = (date: string, language: Language) =>
  new Intl.DateTimeFormat(locales[language], {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(date));

export function Changelog({ releases }: Extract<Page, { kind: "changelog" }>) {
  const { language, text } = useSite();
  return (
    <main id="content" className="mx-auto max-w-300 px-5 pt-12 pb-18">
      <h1 className="text-[34px] md:text-[42px]">{text.changelog.title}</h1>
      <p className="mt-3 text-muted">{text.changelog.lead}</p>
      {releases.map(({ version, date, html }, index) => (
        <article
          key={version}
          className="mt-8 grid gap-x-7 gap-y-3 border-line border-t pt-8 md:grid-cols-[190px_minmax(0,1fr)]"
        >
          <header>
            <h2 className="text-[26px]">{`v${version}`}</h2>
            <time dateTime={date} className="block text-muted text-sm">
              {showDate(date, language)}
            </time>
            {index === 0 ? (
              <span className="mt-2 inline-block rounded-[3px] border border-current px-2 font-medium text-passed text-xs leading-5">
                {text.changelog.newest}
              </span>
            ) : null}
          </header>
          <div className="min-w-0 max-w-[47rem]">
            <Prose id={`v${version}`} html={html} />
            <a
              href={releasePage(version)}
              className="mt-4 inline-block text-accent underline underline-offset-3"
            >
              {text.changelog.onGithub}
            </a>
          </div>
        </article>
      ))}
    </main>
  );
}
