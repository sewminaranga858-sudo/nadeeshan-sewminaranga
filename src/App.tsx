import React, { useState, useCallback, useRef } from "react";
import { Upload, X, Image as ImageIcon, Download, Settings, Wand2, CheckCircle2, ChevronRight, Sliders, Hash, DownloadCloud } from "lucide-react";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import { ImageFile, AppOptions, PRESETS } from "./types";
import { processImage, ProcessOptions, fileToBase64 } from "./lib/imageUtils";
import { getSeoMetadata } from "./lib/gemini";

const DEFAULT_OPTIONS: AppOptions = {
  resolutionWidth: 1000,
  resolutionHeight: 1000,
  targetSize: "small",
  format: "image/webp",
  background: "classic",
  backgroundColorHex: "#FFFFFF",
  compressionLevel: "high",
  aspectRatio: "original",
  qualityParams: "balanced",
  isolateMainItem: false,
  addMetadata: false,
  customPrompt: "",
};

export default function App() {
  const [images, setImages] = useState<ImageFile[]>([]);
  const [options, setOptions] = useState<AppOptions>(DEFAULT_OPTIONS);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(Array.from(e.target.files));
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  };

  const addFiles = (files: File[]) => {
    const newImages = files.map((file) => ({
      id: Math.random().toString(36).substring(7),
      file,
      previewUrl: URL.createObjectURL(file),
      status: "idle" as const,
      originalSize: file.size,
      metadata: { title: "", altText: "", description: "", suggestedThemeColor: "" }
    }));
    setImages((prev) => [...prev, ...newImages].slice(0, 8)); // Max 8 images
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const img = prev.find((i) => i.id === id);
      if (img) {
        URL.revokeObjectURL(img.previewUrl);
        if (img.optimizedPreviewUrl) URL.revokeObjectURL(img.optimizedPreviewUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const mapOptionsToProcessOptions = (opts: AppOptions): ProcessOptions => {
    let targetSizeKB: number | undefined;
    if (opts.targetSize === "ultra") targetSizeKB = 50;
    else if (opts.targetSize === "small") targetSizeKB = 100;

    let qualityLevel = 0.8;
    if (opts.qualityParams === "high") qualityLevel = 0.9;
    if (opts.qualityParams === "max_compress") qualityLevel = 0.6;
    if (opts.compressionLevel === "max") qualityLevel *= 0.7;

    return {
      resolutionWidth: opts.resolutionWidth,
      resolutionHeight: opts.resolutionHeight,
      targetSizeKB,
      format: opts.format,
      background: opts.background,
      backgroundColorHex: opts.backgroundColorHex,
      qualityLevel,
      aspectRatio: opts.aspectRatio,
      isolateMainItem: opts.isolateMainItem,
      customPrompt: opts.customPrompt,
    };
  };

  const updateImageMetadata = (id: string, field: keyof NonNullable<ImageFile['metadata']>, value: string) => {
    setImages(prev => prev.map(img => {
      if (img.id === id) {
        return {
          ...img,
          metadata: {
            // @ts-ignore
            ...img.metadata,
            [field]: value
          }
        };
      }
      return img;
    }));
  };

  const generateMetadataForImage = async (img: ImageFile) => {
    setImages((prev) => prev.map((i) => i.id === img.id ? { ...i, status: "processing", progress: "Generating SEO..." } : i));
    try {
      const base64 = await fileToBase64(img.file);
      const parts = base64.split(",");
      const metadata = await getSeoMetadata(parts[1], img.file.type, options.customPrompt);
      if (metadata) {
        setImages((prev) => prev.map((i) => i.id === img.id ? { 
          ...i, 
          status: "idle", 
          metadata: { ...i.metadata, ...metadata } 
        } : i));
      } else {
        setImages((prev) => prev.map((i) => i.id === img.id ? { ...i, status: "idle" } : i));
      }
    } catch (e: any) {
      setImages((prev) => prev.map((i) => i.id === img.id ? { ...i, status: "error", error: e.message } : i));
    }
  };

  const processSingleImage = async (img: ImageFile) => {
    try {
      setImages((prev) => prev.map((i) => i.id === img.id ? { ...i, status: "processing", progress: "Starting..." } : i));
      
      const pOptions = mapOptionsToProcessOptions(options);
      
      if (img.metadata?.suggestedThemeColor && options.background === "theme") {
        pOptions.backgroundColorHex = img.metadata.suggestedThemeColor;
      }

      setImages((prev) => prev.map((i) => i.id === img.id ? { ...i, progress: "Processing image..." } : i));
      const blob = await processImage(img.file, pOptions, (prog) => {
        setImages((prev) => prev.map((i) => i.id === img.id ? { ...i, progress: prog } : i));
      });

      const optUrl = URL.createObjectURL(blob);
      setImages((prev) => prev.map((i) => i.id === img.id ? { 
        ...i, 
        status: "done", 
        optimizedBlob: blob, 
        optimizedPreviewUrl: optUrl, 
        optimizedSize: blob.size,
      } : i));
    } catch (error: any) {
      console.error(error);
      setImages((prev) => prev.map((i) => i.id === img.id ? { ...i, status: "error", error: error.message } : i));
    }
  };

  const handleProcessAll = async () => {
    setIsProcessingAll(true);
    for (const img of images) {
      if (img.status !== "done") {
        await processSingleImage(img);
      }
    }
    setIsProcessingAll(false);
  };

  const downloadAll = async () => {
    const doneImages = images.filter(i => i.status === "done" && i.optimizedBlob);
    if (doneImages.length === 0) return;

    if (doneImages.length === 1) {
      const img = doneImages[0];
      const ext = options.format.split("/")[1];
      saveAs(img.optimizedBlob!, `optimized_${img.file.name.split(".")[0]}.${ext}`);
      return;
    }

    const zip = new JSZip();
    doneImages.forEach((img, index) => {
      const ext = options.format.split("/")[1];
      zip.file(`optimized_${index}_${img.file.name.split(".")[0]}.${ext}`, img.optimizedBlob!);
      
      // If metadata generated, add a txt file next to it
      if (img.metadata) {
        let metaText = `Title: ${img.metadata.title}\nAlt Text: ${img.metadata.altText}\nDescription: ${img.metadata.description}\nTheme Color: ${img.metadata.suggestedThemeColor}\n`;
        zip.file(`metadata_${index}_${img.file.name.split(".")[0]}.txt`, metaText);
      }
    });

    const content = await zip.generateAsync({ type: "blob" });
    saveAs(content, "optimized_images.zip");
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  return (
    <div className="min-h-screen bg-neutral-100/50 font-sans text-neutral-900">
      {/* Header */}
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-10">
        <div className="max-w-[1600px] mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 bg-blue-600 text-white rounded-lg flex items-center justify-center shadow-sm">
              <Wand2 size={18} />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-800">
              Website Image Optimizer Pro <span className="font-normal text-neutral-500 text-sm ml-2">- For Small Hosting</span>
            </h1>
          </div>
          <button 
            onClick={downloadAll}
            disabled={!images.some(i => i.status === 'done')}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-neutral-300 disabled:cursor-not-allowed text-white px-5 py-2 rounded-full font-medium transition-colors flex items-center space-x-2 text-sm"
          >
            <DownloadCloud size={18} />
            <span>Download Ready Images</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto p-6 h-[calc(100vh-64px)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 h-full">
          
          {/* Left Pane: Images & Preview */}
          <div className="lg:col-span-8 flex flex-col space-y-6 h-full overflow-hidden">
            {/* Presets */}
            <div className="flex space-x-3 overflow-x-auto pb-2 shrink-0 hide-scrollbar">
              <span className="text-sm font-semibold flex items-center text-neutral-500 mr-2 uppercase tracking-wider">Presets</span>
              {Object.entries(PRESETS).map(([name, preset]) => (
                <button
                  key={name}
                  onClick={() => setOptions(preset)}
                  className="px-4 py-1.5 bg-white border border-neutral-200 rounded-full text-sm font-medium hover:border-blue-500 hover:text-blue-600 transition-colors whitespace-nowrap"
                >
                  {name.replace(/([A-Z])/g, ' $1').trim()}
                </button>
              ))}
            </div>

            {/* Upload Area */}
            {images.length === 0 ? (
              <div 
                className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-neutral-300 rounded-3xl bg-white hover:bg-neutral-50 hover:border-blue-400 transition-all cursor-pointer group"
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="w-16 h-16 bg-blue-50 text-blue-500 rounded-2xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                  <Upload size={32} />
                </div>
                <h3 className="text-xl font-semibold mb-2">Drag & drop photos here</h3>
                <p className="text-neutral-500 mb-6 text-sm">Support JPG, PNG, WEBP (up to 8 images at once)</p>
                <div className="px-6 py-2.5 bg-neutral-900 text-white rounded-full font-medium hover:bg-neutral-800 transition-colors shadow-lg">
                  Browse Files
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar space-y-6 pb-20">
                <div 
                  className="border-2 border-dashed border-neutral-300 rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer hover:bg-neutral-50 hover:border-blue-400 transition-colors bg-white mt-2 shrink-0"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <p className="text-sm font-medium text-neutral-600 flex items-center">
                    <Upload size={16} className="mr-2" /> Add more images (Max 8)
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {images.map(img => (
                    <div key={img.id} className="bg-white rounded-2xl border border-neutral-200 overflow-hidden shadow-sm flex flex-col relative group">
                      <button 
                        onClick={(e) => { e.stopPropagation(); removeImage(img.id); }}
                        className="absolute top-2 right-2 bg-black/50 text-white p-1.5 rounded-full hover:bg-red-500 backdrop-blur-md opacity-0 group-hover:opacity-100 transition-opacity z-10"
                      >
                        <X size={14} />
                      </button>
                      
                      <div className="flex h-48 bg-neutral-100 relative">
                        {/* Original */}
                        <div className="flex-1 relative border-r border-white/20">
                          <img src={img.previewUrl} className="w-full h-full object-contain" />
                          <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-sm text-white text-[10px] uppercase font-bold tracking-wider px-2 py-1 rounded">Original</div>
                          <div className="absolute bottom-2 left-2 bg-black/60 backdrop-blur-sm text-white text-xs px-2 py-1 rounded">{formatBytes(img.originalSize)}</div>
                        </div>
                        {/* Optimized */}
                        <div className="flex-1 relative bg-[url('https://upload.wikimedia.org/wikipedia/commons/4/47/PNG_transparency_demonstration_1.png')] bg-center bg-cover">
                          {img.optimizedPreviewUrl ? (
                            <img src={img.optimizedPreviewUrl} className="w-full h-full object-contain backdrop-blur-sm bg-white/60" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center backdrop-blur-sm bg-white/60">
                              <ImageIcon className="text-neutral-300 w-12 h-12" />
                            </div>
                          )}
                          <div className="absolute top-2 left-2 bg-blue-600/90 text-white text-[10px] uppercase font-bold tracking-wider px-2 py-1 rounded">Optimized</div>
                          {img.optimizedSize && (
                            <div className="absolute bottom-2 right-2 bg-emerald-500/90 text-white text-xs font-bold px-2 py-1 rounded">
                              {formatBytes(img.optimizedSize)}
                            </div>
                          )}
                        </div>
                      </div>
                      
                      <div className="p-4 border-t border-neutral-100 flex items-center justify-between bg-white overflow-hidden">
                        <div className="flex-1 min-w-0 pr-4">
                          <h4 className="text-sm font-semibold truncate text-neutral-800">{img.file.name}</h4>
                          <span className="text-xs text-neutral-500 flex items-center mt-1">
                            {img.status === 'idle' && 'Waiting'}
                            {img.status === 'processing' && <span className="text-blue-500 flex items-center"><div className="w-2 h-2 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mr-2" /> {img.progress || 'Processing...'}</span>}
                            {img.status === 'done' && <span className="text-emerald-600 flex items-center"><CheckCircle2 size={12} className="mr-1" /> Optimized ({Math.round(100 - ((img.optimizedSize! / img.originalSize) * 100))}% smaller)</span>}
                            {img.status === 'error' && <span className="text-red-500 truncate">{img.error}</span>}
                          </span>
                        </div>
                        {img.status === 'idle' && (
                          <button 
                            onClick={() => processSingleImage(img)}
                            className="bg-neutral-100 hover:bg-blue-50 hover:text-blue-600 text-neutral-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap"
                          >
                            Optimize
                          </button>
                        )}
                        {img.status === 'done' && (
                          <button 
                            onClick={() => saveAs(img.optimizedBlob!, `optimized_${img.file.name.split(".")[0]}.${options.format.split('/')[1]}`)}
                            className="bg-blue-50 text-blue-600 hover:bg-blue-100 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap"
                          >
                            Download
                          </button>
                        )}
                      </div>
                      {/* Metadata Area */}
                      {options.addMetadata && (
                        <div className="px-4 pb-4 pt-4 bg-neutral-50/50 border-t border-neutral-100 mt-auto text-xs space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="font-semibold text-neutral-700 flex items-center">
                              <Wand2 size={14} className="mr-1.5 text-purple-500" /> SEO Meta Fields
                            </div>
                            <button 
                              onClick={() => generateMetadataForImage(img)}
                              disabled={img.status === "processing"}
                              className="text-[10px] bg-purple-100 text-purple-700 hover:bg-purple-200 px-2 py-1 rounded font-medium transition"
                            >
                              Auto-Fill with AI
                            </button>
                          </div>
                          
                          <div className="space-y-2">
                            <div>
                              <label className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider mb-1 block">Title</label>
                              <input 
                                type="text"
                                placeholder="E.g., Red Running Shoes"
                                value={img.metadata?.title || ""}
                                onChange={(e) => updateImageMetadata(img.id, 'title', e.target.value)}
                                className="w-full bg-white border border-neutral-200 rounded-lg px-2.5 py-1.5 focus:border-purple-400 focus:ring-1 focus:ring-purple-400 outline-none transition"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider mb-1 block">Alt Text</label>
                              <input 
                                type="text"
                                placeholder="Descriptive text for screen readers..."
                                value={img.metadata?.altText || ""}
                                onChange={(e) => updateImageMetadata(img.id, 'altText', e.target.value)}
                                className="w-full bg-white border border-neutral-200 rounded-lg px-2.5 py-1.5 focus:border-purple-400 focus:ring-1 focus:ring-purple-400 outline-none transition"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider mb-1 block">Description</label>
                              <textarea 
                                placeholder="A longer description..."
                                value={img.metadata?.description || ""}
                                onChange={(e) => updateImageMetadata(img.id, 'description', e.target.value)}
                                className="w-full bg-white border border-neutral-200 rounded-lg px-2.5 py-1.5 focus:border-purple-400 focus:ring-1 focus:ring-purple-400 outline-none transition h-14 resize-none"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            <input 
              type="file" 
              multiple 
              accept="image/*" 
              className="hidden" 
              ref={fileInputRef} 
              onChange={handleFileChange} 
            />
          </div>

          {/* Right Pane: Options Panel */}
          <aside className="lg:col-span-4 bg-white border border-neutral-200 rounded-3xl h-full flex flex-col overflow-hidden shadow-sm">
            <div className="p-5 border-b border-neutral-200 bg-neutral-50 shrink-0 flex items-center justify-between">
              <h2 className="text-lg font-bold flex items-center text-neutral-800">
                <Settings size={18} className="mr-2 text-neutral-500" /> Options Panel
              </h2>
              {images.length > 0 && images.some(i => i.status !== 'done' && i.status !== 'processing') && (
                <button 
                  onClick={handleProcessAll}
                  disabled={isProcessingAll}
                  className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm font-semibold hover:bg-blue-700 transition"
                >
                  {isProcessingAll ? "Processing..." : "Optimize All"}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-8">
              
              {/* Output Settings */}
              <section className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-widest text-neutral-400">Core Output</h3>
                
                <div>
                  <label className="text-sm font-semibold mb-1.5 block text-neutral-700">Target File Size</label>
                  <select 
                    value={options.targetSize} 
                    onChange={e => setOptions({...options, targetSize: e.target.value as any})}
                    className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                  >
                    <option value="ultra">Ultra Small (Host friendly, {"<"}50KB)</option>
                    <option value="small">Small ({"<"}100KB)</option>
                    <option value="balanced">Balanced (Better quality)</option>
                    <option value="none">No strict cap</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-sm font-semibold mb-1.5 block text-neutral-700">Format</label>
                    <select 
                      value={options.format} 
                      onChange={e => setOptions({...options, format: e.target.value as any})}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:border-blue-500 outline-none"
                    >
                      <option value="image/webp">WebP (Best)</option>
                      <option value="image/jpeg">JPEG</option>
                      <option value="image/png">PNG</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-sm font-semibold mb-1.5 block text-neutral-700">Compression</label>
                    <select 
                      value={options.compressionLevel} 
                      onChange={e => setOptions({...options, compressionLevel: e.target.value as any})}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:border-blue-500 outline-none"
                    >
                      <option value="max">Maximum</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-sm font-semibold mb-1.5 block text-neutral-700">Max Width (px)</label>
                    <input 
                      type="number" min="10" max="8000" step="1"
                      value={options.resolutionWidth}
                      onChange={e => setOptions({...options, resolutionWidth: parseInt(e.target.value) || 100})}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:border-blue-500 outline-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-semibold mb-1.5 block text-neutral-700">Max Height (px)</label>
                    <input 
                      type="number" min="10" max="8000" step="1"
                      value={options.resolutionHeight}
                      onChange={e => setOptions({...options, resolutionHeight: parseInt(e.target.value) || 100})}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:border-blue-500 outline-none font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-sm font-semibold mb-1.5 block text-neutral-700 flex justify-between">
                    Aspect Ratio
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {["original", "square", "16:9", "custom"].map(ratio => (
                      <button 
                        key={ratio}
                        onClick={() => setOptions({...options, aspectRatio: ratio as any})}
                        className={`text-xs font-semibold py-1.5 rounded-lg border flex flex-col items-center justify-center h-12 transition-colors ${
                          options.aspectRatio === ratio 
                            ? "bg-blue-50 border-blue-500 text-blue-700" 
                            : "bg-white border-neutral-200 text-neutral-500 hover:bg-neutral-50"
                        }`}
                      >
                        {ratio === "square" ? "Square" : ratio === "original" ? "Orig" : ratio === "custom" ? "Custom" : ratio}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Editing & Background */}
              <section className="space-y-4 pt-4 border-t border-neutral-100">
                <h3 className="text-xs font-bold uppercase tracking-widest text-neutral-400 flex items-center">
                  <Sliders size={14} className="mr-1.5" /> Editing & AI
                </h3>

                <div>
                  <label className="text-sm font-semibold mb-1.5 block text-neutral-700">Background Processing</label>
                  <select 
                    value={options.background} 
                    onChange={e => setOptions({...options, background: e.target.value as any})}
                    className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:border-blue-500 outline-none"
                  >
                    <option value="classic">Keep Original</option>
                    <option value="transparent">Remove (Transparent)</option>
                    <option value="solid">Replace with Solid Color</option>
                    <option value="theme">AI Theme Match (Auto)</option>
                  </select>
                </div>

                {options.background === "solid" && (
                  <div>
                    <label className="text-sm font-semibold mb-1.5 block text-neutral-700">Select Color</label>
                    <div className="flex items-center space-x-3">
                      <input 
                        type="color" 
                        value={options.backgroundColorHex}
                        onChange={e => setOptions({...options, backgroundColorHex: e.target.value})}
                        className="w-10 h-10 border-0 rounded-lg cursor-pointer"
                      />
                      <div className="flex-1 relative">
                        <Hash size={14} className="absolute left-3 top-2.5 text-neutral-400" />
                        <input 
                          type="text" 
                          value={options.backgroundColorHex.replace("#", "")}
                          onChange={e => setOptions({...options, backgroundColorHex: "#" + e.target.value})}
                          className="w-full bg-neutral-50 border border-neutral-200 rounded-xl pl-8 pr-3 py-2 text-sm uppercase font-mono"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <label className="flex items-start space-x-3 p-3 bg-blue-50/50 rounded-xl border border-blue-100 cursor-pointer hover:bg-blue-50 transition-colors">
                  <div className="flex items-center h-5">
                    <input 
                      type="checkbox" 
                      checked={options.isolateMainItem}
                      onChange={e => setOptions({...options, isolateMainItem: e.target.checked})}
                      className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                    />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-neutral-800">Detect & Isolate Main Item</span>
                    <span className="text-xs text-neutral-500 mt-0.5">Use AI to automatically crop the main product.</span>
                  </div>
                </label>

                <label className="flex items-start space-x-3 p-3 bg-purple-50/50 rounded-xl border border-purple-100 cursor-pointer hover:bg-purple-50 transition-colors">
                  <div className="flex items-center h-5">
                    <input 
                      type="checkbox" 
                      checked={options.addMetadata}
                      onChange={e => setOptions({...options, addMetadata: e.target.checked})}
                      className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500"
                    />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-neutral-800 text-purple-900">Include SEO Metadata Editor</span>
                    <span className="text-xs text-neutral-500 mt-0.5 text-purple-600/80">Add custom fields for Title and Alt Text per image.</span>
                  </div>
                </label>
              </section>

              <section className="space-y-4 pt-4 border-t border-neutral-100">
                <h3 className="text-xs font-bold uppercase tracking-widest text-neutral-400">Custom Prompts</h3>
                
                <div>
                  <label className="text-sm font-semibold mb-1.5 block text-neutral-700">Item Description / Context</label>
                  <textarea 
                    value={options.customPrompt}
                    onChange={e => setOptions({...options, customPrompt: e.target.value})}
                    placeholder="e.g., Red Nike running shoes. Target audience: runners. Emphasize lightweight."
                    className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 text-sm focus:border-blue-500 outline-none h-24 resize-none"
                  />
                  <p className="text-xs text-neutral-500 mt-1">Provide hints for SEO metadata generation or theme color matching.</p>
                </div>
              </section>
            </div>
          </aside>
        </div>
      </main>

      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #e5e5e5; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #d4d4d4; }
      `}} />
    </div>
  );
}

