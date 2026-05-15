import type { Gemma4Response } from '../types/gemma4';
import { llmChat } from './llmClient';

const VISION_PROMPT = `Analyze this food pantry shelf image. Identify visible food items and group them.

Return ONLY valid JSON, no markdown:
{
  "rawCaption": "one sentence describing what you see",
  "categories": [
    {"name": "Category Name", "items": ["Specific Item"], "confidence": 0.95}
  ]
}

Allowed categories:
Grains, Canned Goods, Produce, Dairy, Protein, Snacks,
Baby & Kids, Bread & Bakery, Beverages, Condiments, Frozen, Prepared Meals.`;

function extractJsonObjects(raw: string): string[] {
  const objects: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < raw.length; index++) {
    const char = raw[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{') {
      if (depth === 0) start = index;
      depth++;
      continue;
    }

    if (char === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        objects.push(raw.slice(start, index + 1));
        start = -1;
      }
    }
  }

  return objects;
}

function parseAnalysisJson(rawResponse: string): Omit<Gemma4Response, 'analyzedAt'> {
  const cleaned = rawResponse.replace(/```json|```/g, '').trim();
  const candidates = extractJsonObjects(cleaned).reverse();

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Partial<Gemma4Response> & {
        summary?: string;
      };
      if (!Array.isArray(parsed.categories)) continue;

      return {
        rawCaption: parsed.rawCaption ?? parsed.summary ?? 'Food pantry photo analysis',
        categories: parsed.categories.map((category) => ({
          name: String(category.name),
          items: Array.isArray(category.items) ? category.items.map(String) : [],
          confidence: typeof category.confidence === 'number' ? category.confidence : 0.8,
        })),
      };
    } catch {
      // Try the next balanced object in the response.
    }
  }

  throw new Error('Model response did not contain valid JSON');
}

export async function analyzeImage(imageUri: string, base64?: string): Promise<Gemma4Response> {
  let imageBase64 = base64;

  if (!imageBase64) {
    // Web fallback: fetch the blob URI and convert to base64
    const blob = await fetch(imageUri).then((r) => r.blob());
    imageBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  const response = await llmChat([
    {
      role: 'user',
      content: VISION_PROMPT,
      images: [imageBase64],
    },
  ]);

  const parsed = parseAnalysisJson(response.content);
  return { ...parsed, analyzedAt: new Date().toISOString() };
}
