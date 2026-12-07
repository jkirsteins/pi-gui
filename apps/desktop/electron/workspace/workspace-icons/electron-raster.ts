import { nativeImage } from "electron";

/** Decodes any image Chromium understands and returns it as PNG bytes no larger than `maxPixels`. */
export function decodeWithElectron(bytes: Buffer, maxPixels: number): Buffer | undefined {
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) return undefined;
  const { width, height } = image.getSize();
  const scale = Math.min(1, maxPixels / Math.max(width, height));
  const resized =
    scale < 1
      ? image.resize({
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
          quality: "best",
        })
      : image;
  return resized.toPNG();
}
