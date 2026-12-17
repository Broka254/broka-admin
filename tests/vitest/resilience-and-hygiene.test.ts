import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("dashboard resilience and repo hygiene", () => {
  it("provides App Router error and not-found boundaries", () => {
    for (const file of ["app/error.tsx", "app/(dashboard)/error.tsx", "app/not-found.tsx"]) {
      const fullPath = resolve(root, file);
      expect(existsSync(fullPath), `missing ${file}`).toBe(true);
    }
    const dashError = readFileSync(resolve(root, "app/(dashboard)/error.tsx"), "utf8");
    expect(dashError).toContain("reset");
    expect(dashError).toContain('href="/"');
  });

  it("memoizes getAdminSession with React cache to avoid duplicate /auth/me calls", () => {
    const session = readFileSync(resolve(root, "lib/auth/session.ts"), "utf8");
    expect(session).toContain('from "react"');
    expect(session).toContain("cache(async");
  });

  it("keeps dead-end stub routes out of primary sidebar navigation while guiding direct visits", () => {
    const shell = readFileSync(resolve(root, "components/layout/admin-shell.tsx"), "utf8");
    expect(shell).not.toContain('href: "/escrow"');
    expect(shell).not.toContain('href: "/commissions"');
    expect(shell).not.toContain('href: "/zeno/negotiations"');

    const workspace = readFileSync(resolve(root, "components/dashboard/resource-workspace.tsx"), "utf8");
    expect(workspace).toContain("redirectLink");
    expect(workspace).toContain('href: "/finance-integrity"');
    expect(workspace).toContain('href: "/revenue"');
    expect(workspace).toContain('href: "/zeno/activity"');
  });

  it("keeps orphaned config and unused src/assets removed", () => {
    expect(existsSync(resolve(root, "app.config.ts"))).toBe(false);
    expect(existsSync(resolve(root, "src/assets"))).toBe(false);
  });

  it("layers custom component classes under @layer components in app/globals.css", () => {
    const css = readFileSync(resolve(root, "app/globals.css"), "utf8");
    expect(css).toMatch(/@layer components\s*\{[\s\S]*?\.nx-panel\s*\{/);
    expect(css).toMatch(/@layer components\s*\{[\s\S]*?\.deck-surface\s*\{/);
    expect(css).toMatch(/@layer components\s*\{[\s\S]*?\.jv-glass\s*\{/);
  });
});
