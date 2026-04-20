export interface ImageFile {
  id: string;
  file: File;
  previewUrl: string;
  status: "idle" | "processing" | "done" | "error";
  progress?: string;
  error?: string;
  optimizedBlob?: Blob;
  optimizedPreviewUrl?: string;
  metadata?: {
    title: string;
    altText: string;
    description: string;
    suggestedThemeColor: string;
  };
  originalSize: number;
  optimizedSize?: number;
}

export interface AppOptions {
  resolutionWidth: number;
  resolutionHeight: number;
  targetSize: "ultra" | "small" | "balanced" | "none"; // ultra: 50kb, small: 100kb
  format: "image/webp" | "image/png" | "image/jpeg";
  background: "classic" | "transparent" | "solid" | "theme";
  backgroundColorHex: string;
  compressionLevel: "max" | "high" | "medium"; 
  aspectRatio: "original" | "square" | "16:9" | "custom";
  qualityParams: "high" | "balanced" | "max_compress";
  isolateMainItem: boolean;
  addMetadata: boolean;
  customPrompt: string;
}

export const PRESETS = {
  ProductPhoto: {
    resolutionWidth: 800,
    resolutionHeight: 800,
    targetSize: "balanced",
    format: "image/webp",
    background: "transparent",
    backgroundColorHex: "#FFFFFF",
    compressionLevel: "high",
    aspectRatio: "square",
    qualityParams: "high",
    isolateMainItem: true,
    addMetadata: true,
    customPrompt: "",
  } as AppOptions,
  Thumbnail: {
    resolutionWidth: 300,
    resolutionHeight: 300,
    targetSize: "ultra",
    format: "image/webp",
    background: "classic",
    backgroundColorHex: "#FFFFFF",
    compressionLevel: "max",
    aspectRatio: "square",
    qualityParams: "max_compress",
    isolateMainItem: false,
    addMetadata: false,
    customPrompt: "",
  } as AppOptions,
  HeroImage: {
    resolutionWidth: 1920,
    resolutionHeight: 1080,
    targetSize: "balanced",
    format: "image/webp",
    background: "classic",
    backgroundColorHex: "#FFFFFF",
    compressionLevel: "medium",
    aspectRatio: "16:9",
    qualityParams: "high",
    isolateMainItem: false,
    addMetadata: true,
    customPrompt: "",
  } as AppOptions,
  Banner: {
    resolutionWidth: 1200,
    resolutionHeight: 630,
    targetSize: "balanced",
    format: "image/webp",
    background: "theme",
    backgroundColorHex: "#F3F4F6",
    compressionLevel: "high",
    aspectRatio: "custom",
    qualityParams: "high",
    isolateMainItem: false,
    addMetadata: true,
    customPrompt: "",
  } as AppOptions,
  Icon: {
    resolutionWidth: 180,
    resolutionHeight: 180,
    targetSize: "ultra",
    format: "image/png",
    background: "transparent",
    backgroundColorHex: "#FFFFFF",
    compressionLevel: "max",
    aspectRatio: "square",
    qualityParams: "max_compress",
    isolateMainItem: true,
    addMetadata: false,
    customPrompt: "",
  } as AppOptions,
};
