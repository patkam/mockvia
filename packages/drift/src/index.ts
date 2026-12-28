export type { Against, CheckResult, Finding } from "./check.js";
export {
  type CheckOptions,
  checkProject,
  checkUnasked,
  openProjectDocument,
} from "./check-project.js";
export type { Change } from "./compare.js";
export { type Fix, type FixOptions, proposeFix } from "./fix.js";
export {
  type Check,
  currentDrifts,
  type ResponseDrift,
  readReport,
} from "./report.js";
