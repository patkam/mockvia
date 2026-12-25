import { type ReactNode, useId } from "react";
import { classNames } from "./class-names.js";
import { FieldProblem } from "./input.js";

interface FieldProps {
  label: string;
  htmlFor?: string;
  help?: ReactNode;
  problem?: ReactNode;
  children: ReactNode;
}

export function Field({ label, htmlFor, help, problem, children }: FieldProps) {
  return (
    <div className="grid grid-cols-[130px_minmax(0,1fr)] items-start gap-3">
      <label htmlFor={htmlFor} className="pt-1 text-soft">
        {label}
      </label>
      <div className="flex min-w-0 flex-col items-start gap-1">
        {children}
        {problem ? (
          <FieldProblem>{problem}</FieldProblem>
        ) : (
          help && (
            <span className="text-muted text-xs [overflow-wrap:anywhere]">
              {help}
            </span>
          )
        )}
      </div>
    </div>
  );
}

export function TopField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children(id: string): ReactNode;
}) {
  const id = useId();
  return (
    <div className={classNames("flex flex-col gap-1", className)}>
      <label htmlFor={id} className="text-muted text-xs">
        {label}
      </label>
      {children(id)}
    </div>
  );
}
