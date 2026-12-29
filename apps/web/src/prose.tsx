import { useEffect, useRef, useState } from "react";

const messageTime = 2000;

function copyCode({ target }: Event) {
  const button =
    target instanceof Element
      ? target.closest<HTMLElement>("[data-copy]")
      : null;
  const label = button?.querySelector("span");
  const code = button?.closest("figure")?.querySelector("code");
  if (!button || !label || !code) return;
  navigator.clipboard.writeText(code.textContent ?? "").then(
    () => {
      label.textContent = button.dataset.copied ?? "";
      setTimeout(() => {
        label.textContent = button.dataset.copy ?? "";
      }, messageTime);
    },
    () => undefined,
  );
}

export function Prose({ id, html }: { id: string; html?: string | undefined }) {
  const element = useRef<HTMLDivElement>(null);
  const [content] = useState(
    () => html ?? document.getElementById(id)?.innerHTML ?? "",
  );
  useEffect(() => {
    const { current } = element;
    current?.addEventListener("click", copyCode);
    return () => current?.removeEventListener("click", copyCode);
  }, []);
  return (
    <div
      ref={element}
      id={id}
      className="prose"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: the HTML is built from this repository's own docs
      dangerouslySetInnerHTML={{ __html: content }}
    />
  );
}
