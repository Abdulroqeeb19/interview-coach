const { readdirSync } = require("node:fs");
const { join } = require("node:path");

/** builder-util's Arch values, which the packaged binary's name ends with. */
const ARCH_SUFFIX = { 0: "ia32-msvc", 1: "x64-msvc", 2: "armv7l-msvc", 3: "arm64-msvc" };

/** Whether a file named name sits anywhere under dir. */
function contains(dir, name) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  return entries.some((entry) =>
    entry.isDirectory() ? contains(join(dir, entry.name), name) : entry.name === name,
  );
}

/**
 * Fails a Windows package whose unpacked app has no Windows canvas binary: a cross-build installs
 * only the build machine's binary, and such an installer could not OCR an image-only PDF.
 */
module.exports = async function checkWindowsCanvas(context) {
  if (context.electronPlatformName !== "win32") return;
  const suffix = ARCH_SUFFIX[context.arch];
  if (!suffix) {
    throw new Error(`This check does not know the Windows arch ${context.arch}.`);
  }
  const binary = `skia.win32-${suffix}.node`;
  const unpacked = join(context.appOutDir, "resources", "app.asar.unpacked");
  if (!contains(unpacked, binary)) {
    throw new Error(
      `The Windows package has no ${binary}: @napi-rs/canvas installed only the build machine's own binary, so the installer could not OCR an image-only PDF. Build the Windows package on Windows.`,
    );
  }
};
