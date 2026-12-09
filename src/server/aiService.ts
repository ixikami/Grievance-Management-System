import { GoogleGenAI, Type } from '@google/genai';
import {
  DEFAULT_CATEGORIES,
  GLA_DEPARTMENTS,
  GLA_EMERGENCY_CONTACTS,
  GLA_FAQ_ITEMS,
} from '../shared/constants.ts';
import type { AIClassificationResult, GrievancePriority } from '../shared/types.ts';
import { isValidPriorityValue, stripExplicitPiiForAi } from '../shared/validation.ts';

function getGeminiClient(): { ai: GoogleGenAI; model: string } | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai, model };
}

export function isAiConfigured(): boolean {
  return getGeminiClient() !== null;
}

export async function classifyGrievanceWithGemini(input: {
  title: string;
  description: string;
  location?: string | null;
}): Promise<
  | { ok: true; data: AIClassificationResult; model: string }
  | { ok: false; fallback: true; message: string }
> {
  const client = getGeminiClient();
  if (!client) {
    return {
      ok: false,
      fallback: true,
      message: 'AI classification is currently unavailable; please choose category and priority manually.',
    };
  }

  const safeTitle = stripExplicitPiiForAi(input.title.slice(0, 160));
  const safeDescription = stripExplicitPiiForAi(input.description.slice(0, 3500));
  const safeLocation = input.location ? stripExplicitPiiForAi(input.location.slice(0, 160)) : 'Not specified';

  const categoryNames = DEFAULT_CATEGORIES.map((c) => c.name);

  try {
    const response = await client.ai.models.generateContent({
      model: client.model,
      contents: [
        `Classify this anonymized GLA University campus grievance.`,
        `Title: ${safeTitle}`,
        `Location: ${safeLocation}`,
        `Description: ${safeDescription}`,
        `Valid categories: ${categoryNames.join(', ')}`,
        `Valid departments: ${GLA_DEPARTMENTS.join(', ')}`,
      ].join('\n'),
      config: {
        systemInstruction:
          'You triage university campus grievances for GLA University. Pick the single best category from the valid categories list, the best department from the valid departments list, a priority (LOW, MEDIUM, HIGH, URGENT), a concise 1-sentence anonymized summary (max 220 chars, no names/IDs), and whether there is an urgent safety/harassment/distress signal. Never reject a complaint.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedCategory: { type: Type.STRING },
            suggestedDepartment: { type: Type.STRING },
            suggestedPriority: { type: Type.STRING },
            summary: { type: Type.STRING },
            urgencyFlag: { type: Type.BOOLEAN },
            urgencyReason: { type: Type.STRING },
          },
          required: [
            'suggestedCategory',
            'suggestedDepartment',
            'suggestedPriority',
            'summary',
            'urgencyFlag',
            'urgencyReason',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return { ok: false, fallback: true, message: 'AI returned an empty suggestion.' };
    }

    const parsed = JSON.parse(rawText) as Partial<AIClassificationResult>;
    const matchedCat =
      DEFAULT_CATEGORIES.find(
        (c) => c.name.toLowerCase() === String(parsed.suggestedCategory || '').toLowerCase()
      ) ?? DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1];

    const matchedDept =
      GLA_DEPARTMENTS.find(
        (d) => d.toLowerCase() === String(parsed.suggestedDepartment || '').toLowerCase()
      ) ?? matchedCat.department;

    const rawPriority = String(parsed.suggestedPriority || matchedCat.defaultPriority).toUpperCase();
    const suggestedPriority: GrievancePriority = isValidPriorityValue(rawPriority)
      ? rawPriority
      : matchedCat.defaultPriority;

    return {
      ok: true,
      model: client.model,
      data: {
        suggestedCategory: matchedCat.name,
        suggestedDepartment: matchedDept,
        suggestedPriority,
        summary: String(parsed.summary || safeTitle).slice(0, 280),
        urgencyFlag: Boolean(parsed.urgencyFlag),
        urgencyReason: String(parsed.urgencyReason || '').slice(0, 200),
      },
    };
  } catch (error) {
    console.error('Gemini classify error:', error);
    return {
      ok: false,
      fallback: true,
      message: 'AI suggestion service is temporarily unavailable. You can proceed with manual selection.',
    };
  }
}

export async function draftStaffResponseWithGemini(input: {
  title: string;
  category: string;
  status: string;
  recentNotes: string[];
  goal: string;
}): Promise<{ ok: true; draft: string; model: string } | { ok: false; message: string }> {
  const client = getGeminiClient();
  if (!client) {
    return { ok: false, message: 'AI drafting is unavailable because GEMINI_API_KEY is not configured.' };
  }

  try {
    const safeTitle = stripExplicitPiiForAi(input.title.slice(0, 160));
    const safeNotes = input.recentNotes
      .slice(-4)
      .map((n) => stripExplicitPiiForAi(n.slice(0, 400)))
      .join('\n- ');

    const response = await client.ai.models.generateContent({
      model: client.model,
      contents: [
        `Grievance Title: ${safeTitle}`,
        `Category: ${input.category}`,
        `Current Status: ${input.status}`,
        `Recent Public Thread:\n- ${safeNotes || 'No prior messages.'}`,
        `Staff Goal: ${stripExplicitPiiForAi(input.goal.slice(0, 300))}`,
      ].join('\n\n'),
      config: {
        systemInstruction:
          'Draft a polite, empathetic, actionable response from a GLA University grievance coordinator to a student. Keep it under 120 words, clear and respectful, and do not invent facts or promise dates not provided. Staff will review and edit before sending.',
      },
    });

    const draft = (response.text ?? '').trim();
    if (!draft) {
      return { ok: false, message: 'No draft generated.' };
    }
    return { ok: true, draft, model: client.model };
  } catch (error) {
    console.error('Gemini draft error:', error);
    return { ok: false, message: 'Unable to generate AI draft right now.' };
  }
}

export async function checkDuplicatesWithGemini(input: {
  title: string;
  description: string;
  candidates: { trackingCode: string; title: string; location: string | null; status: string }[];
}): Promise<
  | { ok: true; matches: { trackingCode: string; similarityReason: string }[]; sharedIncidentNote: string }
  | { ok: false; message: string }
> {
  const client = getGeminiClient();
  if (!client || input.candidates.length === 0) {
    return { ok: false, message: 'Duplicate check unavailable or no recent candidates in this category.' };
  }

  try {
    const safeTitle = stripExplicitPiiForAi(input.title.slice(0, 160));
    const safeDesc = stripExplicitPiiForAi(input.description.slice(0, 1000));
    const candidateList = input.candidates
      .slice(0, 12)
      .map(
        (c) =>
          `${c.trackingCode} | Status: ${c.status} | Location: ${stripExplicitPiiForAi(c.location || 'N/A')} | Title: ${stripExplicitPiiForAi(c.title)}`
      )
      .join('\n');

    const response = await client.ai.models.generateContent({
      model: client.model,
      contents: [
        `New Grievance:\nTitle: ${safeTitle}\nDescription: ${safeDesc}`,
        `Pre-filtered Recent Same-Category Cases:\n${candidateList}`,
      ].join('\n\n'),
      config: {
        systemInstruction:
          'Compare the new grievance against pre-filtered anonymized campus cases to identify if it appears to be part of a recurring campus issue (such as a shared hostel outage or classroom equipment failure). Never reveal or invent personal student details.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  trackingCode: { type: Type.STRING },
                  similarityReason: { type: Type.STRING },
                },
                required: ['trackingCode', 'similarityReason'],
              },
            },
            sharedIncidentNote: { type: Type.STRING },
          },
          required: ['matches', 'sharedIncidentNote'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return {
      ok: true,
      matches: Array.isArray(parsed.matches) ? parsed.matches.slice(0, 5) : [],
      sharedIncidentNote: String(parsed.sharedIncidentNote || ''),
    };
  } catch (error) {
    console.error('Gemini duplicate check error:', error);
    return { ok: false, message: 'Duplicate analysis temporarily unavailable.' };
  }
}

export async function answerFaqWithGemini(question: string): Promise<{
  ok: true;
  answer: string;
} | {
  ok: false;
  answer: string;
}> {
  const client = getGeminiClient();
  const faqContext = GLA_FAQ_ITEMS.map((item) => `Q: ${item.q}\nA: ${item.a}`).join('\n\n');
  const emergencyContext = GLA_EMERGENCY_CONTACTS.helplines
    .map((h) => `${h.label}: ${h.value}`)
    .join('\n');

  if (!client) {
    return {
      ok: false,
      answer:
        'AI FAQ Assistant is currently offline. Please review the Frequently Asked Questions on this page or sign in with your @gla.ac.in account to submit or track your grievance.',
    };
  }

  try {
    const response = await client.ai.models.generateContent({
      model: client.model,
      contents: [
        `Approved GLA University Portal Knowledge Base:\n${faqContext}`,
        `Emergency & ICC Contacts:\n${emergencyContext}`,
        `Student Question: ${stripExplicitPiiForAi(question.slice(0, 500))}`,
      ].join('\n\n'),
      config: {
        systemInstruction:
          'You are the GLA University Campus Grievance Portal policy assistant. Answer ONLY using the approved knowledge base and contacts provided. Never claim access to private grievances, ticket statuses, or student records. For harassment or safety emergencies, always provide the Chief Proctor / ICC helpline numbers.',
      },
    });

    const answer = (response.text ?? '').trim();
    if (!answer) {
      return {
        ok: false,
        answer: 'Please check the FAQ section or contact the GLA Grievance Cell directly.',
      };
    }
    return { ok: true, answer };
  } catch (error) {
    console.error('Gemini FAQ error:', error);
    return {
      ok: false,
      answer: 'The FAQ assistant could not respond right now. Please refer to the policy FAQ list above.',
    };
  }
}
