import { GoogleGenAI } from '@google/genai';
import type { AnonymizedSkipReason, GeminiInsightResult, MealType } from '../shared/types.ts';

const GEMINI_MODEL = 'gemini-2.5-flash';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets (or .env) to enable Gemini AI Insights.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

/**
 * Strips any accidental roll-number-like patterns (e.g. 24CS042, B21ME104) from free-text
 * reasons before sending anonymized feedback to Gemini.
 */
function scrubPotentialRollNumbers(text: string): string {
  return text
    .replace(/\b\d{2}[A-Z]{2,4}\d{2,5}\b/gi, '[STUDENT]')
    .replace(/\b[A-Z]\d{2}[A-Z]{2,3}\d{2,4}\b/gi, '[STUDENT]')
    .replace(/\broll\s*(no\.?|number)?\s*[:#-]?\s*[A-Z0-9-]{3,16}\b/gi, '[REDACTED]')
    .trim();
}

export async function generateSkipInsights(params: {
  date: string;
  meal: MealType | 'ALL';
  reasons: AnonymizedSkipReason[];
}): Promise<GeminiInsightResult> {
  const ai = getGeminiClient();

  const scrubbedLines = params.reasons
    .slice(0, 250)
    .map((item) => `[${item.meal}] ${scrubPotentialRollNumbers(item.reason)}`)
    .filter((line) => line.length > 0);

  const includesDemoData = params.reasons.some((r) => r.isDemo);

  const systemInstruction = `You are a practical hostel mess operations advisor analyzing anonymized student meal-skip reasons.
Be concise, grounded strictly in the provided skip reasons, and avoid inventing complaints not present in the data.
Return valid JSON matching the requested schema:
- topReasons: exactly 3 primary skip themes ranked by frequency.
- primaryDriver: classify whether skipping is predominantly MENU, SCHEDULE, or MIXED, with estimated menuSharePercent and scheduleSharePercent summing to 100.
- recommendations: exactly 3 concrete, actionable menu or kitchen scheduling recommendations for next week.`;

  const prompt = `Date: ${params.date}
Meal Scope: ${params.meal}
Total Anonymized Skip Reasons Analyzed: ${scrubbedLines.length}

Anonymized student skip feedback (roll numbers stripped):
${scrubbedLines.map((line, i) => `${i + 1}. ${line}`).join('\n')}`;

  const schema = {
    type: 'object',
    properties: {
      topReasons: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            theme: { type: 'string', description: 'Short 2-5 word theme title' },
            mentionShare: {
              type: 'string',
              description: 'Approximate share or frequency label, e.g. ~38% of skip notes',
            },
            summary: {
              type: 'string',
              description: 'One concise sentence explaining what students reported',
            },
          },
          required: ['theme', 'mentionShare', 'summary'],
        },
      },
      primaryDriver: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['MENU', 'SCHEDULE', 'MIXED'],
          },
          menuSharePercent: { type: 'integer' },
          scheduleSharePercent: { type: 'integer' },
          explanation: {
            type: 'string',
            description: '2-sentence operational summary distinguishing menu issues from campus schedule clashes',
          },
        },
        required: ['category', 'menuSharePercent', 'scheduleSharePercent', 'explanation'],
      },
      recommendations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short actionable headline' },
            action: { type: 'string', description: 'Specific kitchen or menu adjustment' },
            expectedImpact: { type: 'string', description: 'Realistic expected waste or attendance impact' },
          },
          required: ['title', 'action', 'expectedImpact'],
        },
      },
    },
    required: ['topReasons', 'primaryDriver', 'recommendations'],
  };

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: prompt,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('Gemini returned an empty response. Please try again.');
      }

      const parsed = JSON.parse(rawText) as {
        topReasons: GeminiInsightResult['topReasons'];
        primaryDriver: GeminiInsightResult['primaryDriver'];
        recommendations: GeminiInsightResult['recommendations'];
      };

      const menuPct = Math.max(0, Math.min(100, Math.round(parsed.primaryDriver.menuSharePercent || 50)));
      const schedulePct = 100 - menuPct;

      return {
        date: params.date,
        meal: params.meal,
        model: GEMINI_MODEL,
        analyzedReasonsCount: scrubbedLines.length,
        includesDemoData,
        generatedAt: new Date().toISOString(),
        topReasons: (parsed.topReasons || []).slice(0, 3),
        primaryDriver: {
          category:
            parsed.primaryDriver.category === 'MENU' ||
            parsed.primaryDriver.category === 'SCHEDULE' ||
            parsed.primaryDriver.category === 'MIXED'
              ? parsed.primaryDriver.category
              : 'MIXED',
          menuSharePercent: menuPct,
          scheduleSharePercent: schedulePct,
          explanation: parsed.primaryDriver.explanation || '',
        },
        recommendations: (parsed.recommendations || []).slice(0, 3),
      };
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number; statusCode?: number })?.status ??
        (err as { statusCode?: number })?.statusCode;
      // Only retry transient 5xx/network issues
      if (status && status >= 400 && status < 500) {
        break;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Failed to generate Gemini AI insights.');
}
