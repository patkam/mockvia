import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./button.js";

const shownForMs = 1500;

export function CopyButton({
  text,
  label,
}: {
  text: string | (() => string);
  label?: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), shownForMs);
    return () => clearTimeout(timer);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  return (
    <Button
      size="small"
      onClick={async () => {
        await navigator.clipboard.writeText(
          typeof text === "string" ? text : text(),
        );
        setCopied(true);
      }}
    >
      <Icon size={13} aria-hidden />
      <span aria-live="polite">
        {copied ? t("copied") : (label ?? t("copy"))}
      </span>
    </Button>
  );
}
