import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function getSeoMetadata(base64Image: string, mimeType: string, customPrompt?: string) {
  try {
    const defaultInstruction = "You are an SEO expert. Analyze this image and provide SEO metadata.";
    const userInstruction = customPrompt ? ` User provided following context/description about this item: "${customPrompt}". Please use this context to generate highly accurate and tailored metadata.` : "";
    const prompt = defaultInstruction + userInstruction;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          inlineData: {
            data: base64Image,
            mimeType: mimeType,
          },
        },
        prompt
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: "A short, descriptive, SEO-friendly title for the image (max 60 chars).",
            },
            altText: {
              type: Type.STRING,
              description: "A detailed but concise alt text describing the image for accessibility and SEO.",
            },
            description: {
              type: Type.STRING,
              description: "A longer description suitable for an image caption or meta description.",
            },
            suggestedThemeColor: {
              type: Type.STRING,
              description: "A hex color code describing the dominant or best theme color for this image.",
            }
          },
          required: ["title", "altText", "description", "suggestedThemeColor"],
        },
      },
    });

    const text = response.text || "{}";
    return JSON.parse(text);
  } catch (error) {
    console.error("Failed to generate SEO metadata", error);
    return null;
  }
}

export async function detectMainObject(base64Image: string, mimeType: string, customPrompt?: string) {
  try {
    const defaultLogic = "Locate the main distinct object or product in this image. Provide its bounding box as normalized coordinates (0 to 1000).";
    const addedContext = customPrompt ? ` The user specifies the following context to help identify it: "${customPrompt}".` : "";
    
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          inlineData: {
            data: base64Image,
            mimeType: mimeType,
          },
        },
        defaultLogic + addedContext
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            ymin: { type: Type.NUMBER },
            xmin: { type: Type.NUMBER },
            ymax: { type: Type.NUMBER },
            xmax: { type: Type.NUMBER }
          },
          required: ["ymin", "xmin", "ymax", "xmax"],
        },
      },
    });

    const text = response.text || "{}";
    const box = JSON.parse(text);
    return {
      ymin: box.ymin / 1000,
      xmin: box.xmin / 1000,
      ymax: box.ymax / 1000,
      xmax: box.xmax / 1000,
    };
  } catch (error) {
    console.error("Failed to detect object", error);
    return null;
  }
}
