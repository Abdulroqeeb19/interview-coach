import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/** electron-builder's afterPack context: "win32" as the platform name, Arch as a number (x64 = 1, arm64 = 3). */
type Hook = (context: {
  appOutDir: string;
  electronPlatformName: string;
  arch: number;
}) => Promise<void>;

const checkWindowsCanvas = createRequire(import.meta.url)("./check-canvas.cjs") as Hook;

const roots: string[] = [];

/** Makes an appOutDir whose unpacked app holds the given binary names under @napi-rs/canvas. */
function appOutDir(binaries: string[]): string {
  const root = mkdtempSync(join(tmpdir(), "canvas-check-"));
  roots.push(root);
  const dir = join(root, "resources", "app.asar.unpacked", "node_modules", "@napi-rs", "canvas");
  mkdirSync(dir, { recursive: true });
  for (const binary of binaries) writeFileSync(join(dir, binary), "");
  return root;
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("checkWindowsCanvas", () => {
  it("fails a win32 x64 package that carries only a Linux canvas binary", async () => {
    const out = appOutDir(["skia.linux-x64-gnu.node"]);
    await expect(
      checkWindowsCanvas({ appOutDir: out, electronPlatformName: "win32", arch: 1 }),
    ).rejects.toThrow("The Windows package has no skia.win32-x64-msvc.node");
  });

  it("passes a win32 x64 package that carries the Windows canvas binary", async () => {
    const out = appOutDir(["skia.win32-x64-msvc.node"]);
    await expect(
      checkWindowsCanvas({ appOutDir: out, electronPlatformName: "win32", arch: 1 }),
    ).resolves.toBeUndefined();
  });

  it("finds the binary in the platform package, not only beside the loader", async () => {
    const root = mkdtempSync(join(tmpdir(), "canvas-check-"));
    roots.push(root);
    const dir = join(
      root,
      "resources",
      "app.asar.unpacked",
      "node_modules",
      "@napi-rs",
      "canvas-win32-x64-msvc",
    );
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "skia.win32-x64-msvc.node"), "");
    await expect(
      checkWindowsCanvas({ appOutDir: root, electronPlatformName: "win32", arch: 1 }),
    ).resolves.toBeUndefined();
  });

  it("names the arch it expects", async () => {
    const out = appOutDir(["skia.win32-x64-msvc.node"]);
    await expect(
      checkWindowsCanvas({ appOutDir: out, electronPlatformName: "win32", arch: 3 }),
    ).rejects.toThrow("skia.win32-arm64-msvc.node");
  });

  it("ignores non-Windows packages", async () => {
    const out = appOutDir([]);
    await expect(
      checkWindowsCanvas({ appOutDir: out, electronPlatformName: "linux", arch: 1 }),
    ).resolves.toBeUndefined();
    await expect(
      checkWindowsCanvas({ appOutDir: out, electronPlatformName: "darwin", arch: 3 }),
    ).resolves.toBeUndefined();
  });

  it("stays wired into electron-builder as the afterPack hook", () => {
    const config = readFileSync(new URL("../electron-builder.yml", import.meta.url), "utf8");
    expect(config).toMatch(/^afterPack: scripts\/check-canvas\.cjs$/m);
  });
});
