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

  // Strip any accidental markdown code fences
  const raw = response.content.replace(/```json|```/g, '').trim();
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Model response did not contain valid JSON');

  const parsed = JSON.parse(jsonMatch[0]) as Omit<Gemma4Response, 'analyzedAt'>;
  return { ...parsed, analyzedAt: new Date().toISOString() };
}
