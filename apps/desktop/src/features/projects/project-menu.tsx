import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useNavigation } from "../../app/navigation.js";
import { classNames } from "../../components/ui/class-names.js";
import { Menu, MenuItem, MenuLine } from "../../components/ui/menu.js";
import { useCreateProject } from "./create-project-dialog.js";
import { useOpenProject } from "./open-project.js";

export function ProjectMenu() {
  const { t } = useTranslation("projects");
  const { saved, current, openProject } = useAppState();
  const { screen, go } = useNavigation();
  const create = useCreateProject();
  const openExisting = useOpenProject();
  const name = current?.name ?? t("none");
  return (
    <Menu
      trigger={
        <button
          type="button"
          aria-label={`${t("switch")}: ${name}`}
          className="w-full rounded border border-control bg-surface px-2 py-1.5 text-left hover:bg-hover"
        >
          <span className="block text-[11px] text-muted">{t("project")}</span>
          <span className="flex items-center justify-between gap-1">
            <span className="truncate">{name}</span>
            <ChevronDown size={14} aria-hidden className="shrink-0" />
          </span>
        </button>
      }
    >
      {saved.projects.map((project) => (
        <MenuItem
          key={project.path}
          onClick={() => {
            openProject(project);
            if (screen.name === "mock") go({ name: "mocks" });
          }}
        >
          <span
            title={project.path}
            className={classNames(
              "max-w-[260px] flex-1 truncate",
              project.path === current?.path && "font-semibold",
            )}
          >
            {project.name}
          </span>
        </MenuItem>
      ))}
      {saved.projects.length > 0 && <MenuLine />}
      <MenuItem onClick={() => create()}>{t("createMenu")}</MenuItem>
      <MenuItem onClick={openExisting}>{t("openMenu")}</MenuItem>
    </Menu>
  );
}
