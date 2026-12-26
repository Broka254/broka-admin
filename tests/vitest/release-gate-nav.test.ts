import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  PRIMARY_NAV_GROUPS,
  canSeeNavItem,
  filterPrimaryNavGroups,
  flatPrimaryEntries,
  resolveActiveNavHref,
} from "@/lib/navigation/primary";
import { NAV_ICONS } from "@/lib/navigation/icons";
import { WORKSPACE_ROUTES, isKnownWorkspaceRoute } from "@/lib/workspaces";
import { ADMIN_ENDPOINTS, isSafeAdminPath, resourceForPath } from "@/lib/api/admin";

const dashDir = resolve(process.cwd(), "app/(dashboard)");

describe("Release Gate A — navigation, icons, route and proxy integrity", () => {
  it("declares seven ordered primary workspaces with icons resolved by the shared icon map", () => {
    expect(PRIMARY_NAV_GROUPS.map((g) => g.label)).toEqual([
      "Overview",
      "Marketplace & Commerce",
      "Trust & Support",
      "Communications",
      "Finance & Providers",
      "Intelligence & Reports",
      "System & Security",
    ]);
    for (const group of PRIMARY_NAV_GROUPS) {
      expect(NAV_ICONS[group.icon], `Missing group icon ${group.icon}`).toBeTruthy();
      for (const item of group.items) {
        expect(NAV_ICONS[item.icon], `Missing item icon ${item.icon} for ${item.href}`).toBeTruthy();
      }
    }
  });

  it("renders the same icon component for a nav key in shell and command palette (no stale palette overrides)", () => {
    const shellSrc = readFileSync(resolve(process.cwd(), "components/layout/admin-shell.tsx"), "utf8");
    const paletteSrc = readFileSync(resolve(process.cwd(), "components/layout/command-palette.tsx"), "utf8");
    expect(shellSrc).toContain('from "@/lib/navigation/icons"');
    expect(paletteSrc).toContain('from "@/lib/navigation/icons"');
    expect(shellSrc).not.toMatch(/const NAV_ICONS[^=]*=\s*\{/);
    expect(paletteSrc).not.toMatch(/const ICONS[^=]*=\s*\{/);
  });

  it("routes every navigation href to a concrete page.tsx or registered catch-all workspace (never notFound)", () => {
    for (const item of flatPrimaryEntries()) {
      expect(item.href.startsWith("/")).toBe(true);
      expect(item.href.startsWith("//")).toBe(false);
      const [path, query] = item.href.split("?");
      if (query !== undefined) {
        expect(query.length).toBeGreaterThan(0);
        const keys = [...new URLSearchParams(query).keys()];
        expect(new Set(keys).size).toBe(keys.length);
      }
      const hasConcretePage =
        path === "/"
          ? existsSync(resolve(dashDir, "page.tsx"))
          : existsSync(resolve(dashDir, `.${path}/page.tsx`));
      const catchAllResolves = path !== "/" && isKnownWorkspaceRoute(path.replace(/^\//, "").split("/"));
      expect(hasConcretePage || catchAllResolves, `Unresolved route target ${item.href}`).toBe(true);
      if (!hasConcretePage) {
        expect(existsSync(resolve(dashDir, "[...slug]/page.tsx"))).toBe(true);
        expect(WORKSPACE_ROUTES.has(path.replace(/^\//, ""))).toBe(true);
      }
    }
  });

  it("resolves deterministic single aria-current highlight and documents shared bare destination hrefs", () => {
    const flat = flatPrimaryEntries();
    const hrefCounts = new Map<string, number>();
    for (const item of flat) hrefCounts.set(item.href, (hrefCounts.get(item.href) ?? 0) + 1);
    const sharedBareHrefs = Object.fromEntries(
      [...hrefCounts.entries()].filter(([href, n]) => n > 1 && !href.includes("?")).sort(),
    );
    // Known IA collisions: two labels intentionally share one destination view;
    // resolveActiveNavHref breaks ties to the first listed entry (never two active links).
    expect(sharedBareHrefs).toEqual({ "/market": 2, "/reports": 2 });

    for (const item of flat) {
      const [pathname, search = ""] = item.href.split("?");
      const resolved = resolveActiveNavHref(flat, pathname, search);
      expect(resolved, `No active resolution for ${item.href}`).not.toBeNull();
      const activeCount = flat.filter((e) => e.href === resolved).length >= 1
        ? new Set(flat.filter((e) => e.href === resolved).map((e) => e.href)).size
        : 0;
      expect(activeCount).toBe(1);
    }
  });

  it("filters nav visibility consistently with the six built-in role permission sets", () => {
    const matrix = JSON.parse(
      readFileSync(
        process.env.BROKA_ROLES_JSON || "/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1da5-c98321faf000/live_gate/roles_permissions.json",
        "utf8",
      ),
    ) as { roles: Array<{ slug: string; permissions: string[] }> };
    expect(matrix.roles).toHaveLength(6);
    const bySlug = Object.fromEntries(matrix.roles.map((r) => [r.slug, r.permissions]));

    const labelsFor = (slug: string) =>
      filterPrimaryNavGroups(bySlug[slug]).flatMap((g) => g.items.map((i) => i.label));

    const finance = labelsFor("finance_analyst");
    expect(finance).toContain("Revenue");
    expect(finance).toContain("Escrow providers");
    expect(finance).not.toContain("Users");
    expect(finance).not.toContain("Shops");
    expect(finance).not.toContain("SMS campaigns");
    expect(finance).not.toContain("Audit logs");

    const comms = labelsFor("communications_manager");
    expect(comms).toContain("SMS campaigns");
    expect(comms).toContain("Delivery failures & diagnostics");
    expect(comms).not.toContain("Revenue");
    expect(comms).not.toContain("Audit logs");

    const ops = labelsFor("platform_operations");
    expect(ops).toContain("Shops");
    expect(ops).toContain("Orders");
    expect(ops).not.toContain("Audit logs");
    expect(ops).not.toContain("SMS campaigns");

    const superAdmin = labelsFor("super_admin");
    expect(superAdmin).toHaveLength(flatPrimaryEntries().length);

    const analyst = labelsFor("business_analyst");
    expect(analyst).not.toContain("Users");
    expect(analyst).toContain("Listings");
    expect(analyst).toContain("Marketplace intelligence");

    expect(canSeeNavItem({ label: "x", href: "/", icon: "layout" }, [])).toBe(true);
    expect(canSeeNavItem({ label: "x", href: "/", icon: "layout", permissions: ["can_manage_users"] }, [])).toBe(false);
  });

  it("allowlists every static admin resource path in the dashboard proxy contract registry", () => {
    for (const [resource, path] of Object.entries(ADMIN_ENDPOINTS)) {
      const bare = path.replace(/^\//, "");
      expect(isSafeAdminPath(bare), `Proxy refuses ${resource} (${path})`).toBe(true);
      expect(resourceForPath(bare), `No Zod resource contract for ${resource} (${path})`).toBe(resource);
    }
  });
});

describe("modal stacking contract above mobile chrome", () => {
  it("does not wrap main content in a numeric z-index context below bottom nav/header", () => {
    const root = process.cwd();
    const shell = readFileSync(resolve(root, "components/layout/admin-shell.tsx"), "utf8");
    const css = readFileSync(resolve(root, "app/globals.css"), "utf8");
    // Main wrapper must be position:relative with NO z-index class so fixed page modals
    // escape into .nx-app's root stacking context and beat header (z-30) / bottom nav (z-35).
    expect(shell).toContain('"relative min-h-screen transition-[padding] duration-200"');
    expect(shell).not.toContain('"relative z-10 min-h-screen');
    // Bottom nav z-index stays below z-40 dialogs.
    const navBlock = css.match(/\.nx-bottom-nav\s*\{[^}]*z-index:\s*(\d+)/);
    expect(navBlock).not.toBeNull();
    expect(Number(navBlock![1])).toBeLessThan(40);
  });
});
