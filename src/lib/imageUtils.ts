import { removeBackground, Config } from "@imgly/background-removal";
import { detectMainObject } from "./gemini";

export interface ProcessOptions {
  resolutionWidth: number;
  resolutionHeight: number;
  targetSizeKB?: number;
  format: "image/webp" | "image/png" | "image/jpeg";
  background: "classic" | "transparent" | "solid" | "theme";
  backgroundColorHex?: string;
  qualityLevel: number; // 0 to 1
  aspectRatio: "original" | "square" | "16:9" | "custom";
  isolateMainItem: boolean;
  customPrompt?: string;
}

export const processImage = async (
  file: File,
  options: ProcessOptions,
  onProgress?: (progress: string) => void
): Promise<Blob> => {
  let currentFile: File | Blob = file;

  // 1. Remove background if requested
  if (options.background !== "classic") {
    onProgress?.("Removing background...");
    const config: Config = {
      progress: (key, current, total) => {
        // onProgress?.(`Downloading AI models (${Math.round((current / total) * 100)}%)`);
      }
    };
    try {
      currentFile = await removeBackground(currentFile, config);
    } catch (err) {
      console.warn("Background removal failed, continuing with original.", err);
    }
  }

  // Convert current file to Image for canvas operations
  const imgUrl = URL.createObjectURL(currentFile);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = imgUrl;
  });

  let crop = { x: 0, y: 0, w: img.width, h: img.height };

  // 2. Isolate main item using AI bounding box
  if (options.isolateMainItem) {
    onProgress?.("Detecting main item...");
    // Need base64 for gemini
    const base64 = await fileToBase64(file);
    const parts = base64.split(",");
    const box = await detectMainObject(parts[1], file.type, options.customPrompt);
    if (box) {
      const padding = 0.05; // 5% padding
      const ymin = Math.max(0, box.ymin - padding);
      const xmin = Math.max(0, box.xmin - padding);
      const ymax = Math.min(1, box.ymax + padding);
      const xmax = Math.min(1, box.xmax + padding);

      crop = {
        x: xmin * img.width,
        y: ymin * img.height,
        w: (xmax - xmin) * img.width,
        h: (ymax - ymin) * img.height
      };
    }
  }

  onProgress?.("Applying transformations...");

  // 3. Determine target dimensions based on Aspect Ratio and Resolution
  let targetW = options.resolutionWidth;
  let targetH = options.resolutionHeight;

  if (options.aspectRatio === "original") {
    const ratio = crop.w / crop.h;
    if (targetW / targetH > ratio) {
      targetW = targetH * ratio;
    } else {
      targetH = targetW / ratio;
    }
  } else if (options.aspectRatio === "square") {
    const dim = Math.min(targetW, targetH);
    targetW = dim;
    targetH = dim;
  } else if (options.aspectRatio === "16:9") {
    targetH = targetW * (9 / 16);
  }

  // Create canvas
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not get 2d context");

  // Draw background if solid or theme
  if (options.background === "solid" || options.background === "theme") {
    ctx.fillStyle = options.backgroundColorHex || "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
  }

  // Draw the image, scaling it correctly to fit inside target bounding box
  const imgRatio = crop.w / crop.h;
  const targetRatio = targetW / targetH;
  let drawW = targetW;
  let drawH = targetH;
  let drawX = 0;
  let drawY = 0;

  if (options.aspectRatio === "original") {
    drawW = targetW;
    drawH = targetH;
  } else {
    // object-fit: contain logic for the crop vs target canvas
    if (imgRatio > targetRatio) {
      drawH = targetW / imgRatio;
      drawY = (targetH - drawH) / 2;
    } else {
      drawW = targetH * imgRatio;
      drawX = (targetW - drawW) / 2;
    }
  }

  ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, drawX, drawY, drawW, drawH);
  URL.revokeObjectURL(imgUrl);

  // 4. Compress to hit target file size
  onProgress?.("Compressing...");
  let startQuality = options.qualityLevel;
  let bestBlob: Blob | null = null;
  const maxAttempts = 5;

  for (let i = 0; i < maxAttempts; i++) {
    const activeQuality = Math.max(0.1, startQuality - i * 0.15);
    const blob = await new Promise<Blob | null>((resolve) => 
      canvas.toBlob(resolve, options.format, activeQuality)
    );
    if (!blob) continue;
    
    bestBlob = blob;
    
    if (options.targetSizeKB) {
      const sizeKB = blob.size / 1024;
      if (sizeKB <= options.targetSizeKB) {
        break; // Hit target size!
      }
    } else {
      break; // No target size, just use the first encoding
    }
  }

  if (!bestBlob) throw new Error("Failed to encode image");
  return bestBlob;
};

export function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = error => reject(error);
  });
}
