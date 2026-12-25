import { idSchema, projectFileSchema } from "@mockvia/schema";
import { useTranslation } from "react-i18next";

type Check = (value: string) => string | undefined;

const portSchema = projectFileSchema.shape.port;

export function useChecks() {
  const { t } = useTranslation(["projects", "common"]);
  const required: Check = (value) =>
    value.trim() === "" ? t("common:required") : undefined;
  return {
    required,
    projectName: ((value) =>
      required(value) ??
      (/[\\/:*?"<>|]/.test(value) ? t("badName") : undefined)) as Check,
    port: ((value) =>
      /^\d+$/.test(value.trim()) && portSchema.safeParse(Number(value)).success
        ? undefined
        : t("badPort")) as Check,
    id: (value: string, taken: readonly string[] = []) => {
      if (!idSchema.safeParse(value).success) return t("common:badId");
      return taken.includes(value) ? t("common:taken") : undefined;
    },
    newName: (value: string, taken: readonly string[]) =>
      required(value) ??
      (taken.includes(value.trim()) ? t("common:taken") : undefined),
  };
}
