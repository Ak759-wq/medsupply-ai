import type { ReactNode } from "react";

/** Page title in the serif display face with an uppercase letter-spaced kicker and supporting copy. */
export function PageHeader({
  kicker,
  title,
  children,
}: {
  kicker: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 pb-8 pt-8 tab:pt-12">
      <p className="t-title text-accent">{kicker}</p>
      <h1 className="t-lg">{title}</h1>
      {children ? <div className="max-w-[70ch] text-lg text-muted">{children}</div> : null}
    </header>
  );
}

export function Section({
  title,
  id,
  children,
  actions,
}: {
  title: string;
  id?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex h-full flex-col gap-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id={id} className="t-sm">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
