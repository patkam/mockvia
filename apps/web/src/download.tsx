import { example, installers, releasePage, releases } from "./addresses";
import { showDate } from "./dates";
import { useSite } from "./language";
import { changelogPage, docsPage, type Page } from "./page";
import { Prose } from "./prose";
import release from "./release.json";
import { useSystem } from "./system";

const link = "text-accent underline underline-offset-3";
const button =
  "inline-flex min-h-11 items-center rounded-md px-4 font-medium hover:underline";
const filled = `${button} bg-field text-white`;
const outlined = `${button} border border-control`;

const cards = [
  { system: "windows", files: ["msi"] },
  { system: "mac", files: ["arm", "intel"] },
] as const;

function Cards() {
  const { language, text } = useSite();
  const { download } = text;
  const system = useSystem();
  const sorted = cards.toSorted(
    (a, b) => Number(b.system === system) - Number(a.system === system),
  );
  return (
    <div className="mt-7 grid gap-6 md:grid-cols-2">
      {sorted.map((card) => {
        const isYours = card.system === system;
        const { title, needs, warning } = download[card.system];
        return (
          <section
            key={card.system}
            aria-label={title}
            className={`flex min-w-0 flex-col gap-3.5 rounded-md border p-6 ${
              isYours ? "border-accent ring-1 ring-accent" : "border-line"
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="text-[22px]">{title}</h2>
              {isYours ? (
                <span className="font-medium text-accent text-sm">
                  {download.yours}
                </span>
              ) : null}
            </div>
            <p className="text-[15px] text-muted">{needs}</p>
            {card.files.length > 1 ? (
              <p className="text-[15px]">{download.chooseChip}</p>
            ) : null}
            {card.files.map((name) => {
              const { megabytes, sha256 } = release.files[name];
              const label = download.files[name];
              return (
                <div key={name} className="rounded bg-soft px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p>
                      {label}
                      <span className="block text-muted text-sm">
                        {`${megabytes} MB`}
                      </span>
                    </p>
                    <a
                      href={installers[name]}
                      aria-label={download.getNamed.replace("{name}", label)}
                      className={isYours ? filled : outlined}
                    >
                      {download.get}
                    </a>
                  </div>
                  <p className="mt-2 break-all font-mono text-muted text-xs">
                    {`SHA-256 ${sha256}`}
                  </p>
                </div>
              );
            })}
            <p className="text-[15px] text-muted">{warning}</p>
            <a
              href={docsPage(language, "install")}
              className={`${link} text-[15px]`}
            >
              {download.steps}
            </a>
          </section>
        );
      })}
    </div>
  );
}

export function Download({ cli, mcp }: Extract<Page, { kind: "download" }>) {
  const { language, text } = useSite();
  const { download } = text;
  return (
    <main id="content" className="mx-auto max-w-300 px-5 pt-12 pb-18">
      <h1 className="text-[34px] md:text-[42px]">{download.title}</h1>
      <p className="mt-3 max-w-[40em] text-muted">{download.lead}</p>
      <p className="mt-3.5">
        {download.latest
          .replace("{version}", release.version)
          .replace(
            "{date}",
            showDate(release.published[0]?.date ?? "", language),
          )}{" "}
        <a href={changelogPage(language)} className={link}>
          {download.whatsNew}
        </a>
      </p>
      <Cards />
      <p className="mt-4.5 flex flex-wrap gap-x-6 gap-y-2">
        <a href={releasePage(release.version)} className={link}>
          {download.all}
        </a>
        <a href={releases} className={link}>
          {download.older}
        </a>
      </p>

      <section className="pt-14">
        <h2 className="text-[26px]">{download.afterHeading}</h2>
        <p className="mt-2 max-w-[44em] text-muted">{download.afterLead}</p>
        <div className="mt-4.5 flex flex-wrap gap-2.5">
          <a href={docsPage(language, "quick-start")} className={filled}>
            {download.quickStart}
          </a>
          <a href={example} className={outlined}>
            {download.example}
          </a>
        </div>
      </section>

      <section className="pt-14">
        <h2 className="text-[26px]">{download.devHeading}</h2>
        <div className="mt-5 grid gap-x-7 gap-y-9 lg:grid-cols-2">
          <div className="min-w-0">
            <h3 className="text-xl">{download.cliHeading}</h3>
            <p className="mt-2 mb-4 text-muted">{download.cliLead}</p>
            <Prose id="cli" html={cli.html} />
            <a
              href={docsPage(language, "reference-cli")}
              className={`${link} mt-3 inline-block`}
            >
              {download.cliGuide}
            </a>
          </div>
          <div className="min-w-0">
            <h3 className="text-xl">{download.mcpHeading}</h3>
            <p className="mt-2 mb-4 text-muted">{download.mcpLead}</p>
            <Prose id="mcp" html={mcp.html} />
            <a
              href={docsPage(language, "claude")}
              className={`${link} mt-3 inline-block`}
            >
              {download.mcpGuide}
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
