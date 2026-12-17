import { Injectable, Logger } from '@nestjs/common';
import { ChatOpenAI } from '@langchain/openai';
import type { RetrievedChunk } from '../rag/contracts/rag.contracts';

// ---------------------------------------------------------------------------
// Public types — compatible with the union aliases in orchestrator.service.ts
// ---------------------------------------------------------------------------

export type ClassifiedIntent = {
  intent: 'sales' | 'support' | 'policy_analysis' | 'claim_intake' | 'admin' | 'unknown';
  agent: 'COMMERCIAL' | 'SUPPORT' | 'POLICY_ANALYST' | 'CLAIMS' | 'ADMIN';
};

export type GeneratedResponse = {
  draftMessages: string[];
  suggestedNextQuestions: string[];
};

export type ConversationTurn = {
  speaker: 'ASEGURADO' | 'PRODUCTOR';
  text: string;
};

type Agent = ClassifiedIntent['agent'];

// ---------------------------------------------------------------------------
// Validation sets for defensive parsing
// ---------------------------------------------------------------------------

const VALID_INTENTS = new Set<string>([
  'sales', 'support', 'policy_analysis', 'claim_intake', 'admin', 'unknown',
]);

const AGENT_BY_INTENT: Record<ClassifiedIntent['intent'], Agent> = {
  claim_intake: 'CLAIMS',
  policy_analysis: 'POLICY_ANALYST',
  sales: 'COMMERCIAL',
  admin: 'ADMIN',
  support: 'SUPPORT',
  unknown: 'SUPPORT',
};

// ---------------------------------------------------------------------------
// System prompts
// ---------------------------------------------------------------------------

const CLASSIFY_SYSTEM = `\
Clasificá el tema de una conversación entre un asegurado y su productor de seguros.
- claim_intake: hubo un daño, choque, robo, rotura, granizo o accidente.
- policy_analysis: pregunta qué cubre o hasta cuándo vale su póliza, sin daño ocurrido.
- sales: quiere cotizar o contratar un seguro nuevo.
- admin: usuarios o acceso al sistema.
- support: cualquier otra cosa.
- unknown: no se entiende.

Respondé SOLO con JSON: {"intent":"<tema>"}`;

/** What each agent is about and which facts are worth asking for. */
const AGENT_TOPICS: Record<Agent, string> = {
  CLAIMS:
    'Tema: siniestro. Tono empático. Datos útiles para la denuncia: qué pasó, cuándo, dirección, daños, fotos y si hubo heridos.',
  POLICY_ANALYST:
    'Tema: consulta de póliza. Tono claro. Basate en el contexto si lo hay. Datos útiles: compañía, número de póliza y qué cobertura quiere revisar.',
  COMMERCIAL:
    'Tema: cotización. Datos útiles para cotizar: qué quiere asegurar, año y modelo, patente, uso, dónde se guarda, cobertura deseada y DNI del titular.',
  SUPPORT: 'Tema: consulta general. Usá el contexto si ayuda a responder.',
  ADMIN: 'Tema: administración del sistema. Datos útiles: qué usuario o permiso necesita gestionar.',
};

/**
 * Small local models write slowly, so follow-up questions are requested only
 * when the caller shows them.
 */
function buildGenerateSystem(agent: Agent, withQuestions: boolean): string {
  const shape = withQuestions
    ? '{"knownFacts":["..."],"draftMessages":["..."],"suggestedNextQuestions":["...","..."]}'
    : '{"knownFacts":["..."],"draftMessages":["..."]}';
  return `\
Sos el asistente de un productor de seguros argentino. Escribís el próximo mensaje que el PRODUCTOR le manda al ASEGURADO.
${AGENT_TOPICS[agent]}

Pasos:
1. knownFacts: anotá los datos que el ASEGURADO ya dio.
2. draftMessages: un solo mensaje breve (2 o 3 oraciones). Primero respondé lo que preguntó, después confirmá lo que ya dijo y pedí solo UN dato que falte. Nunca preguntes algo que esté en knownFacts.
${withQuestions ? '3. suggestedNextQuestions: otros datos que faltan, como preguntas cortas.\n' : ''}\
Español rioplatense con voseo (podés, tenés, mandame). No inventes coberturas, montos ni plazos. Si no sabés algo, decí que lo vas a confirmar.

Respondé SOLO con JSON: ${shape}`;
}

const CLASSIFY_SCHEMA = {
  type: 'object',
  properties: { intent: { type: 'string', enum: [...VALID_INTENTS] } },
  required: ['intent'],
};

function buildGenerateSchema(withQuestions: boolean): object {
  const strings = (minItems: number, maxItems: number) => ({
    type: 'array',
    items: { type: 'string' },
    minItems,
    maxItems,
  });
  return {
    type: 'object',
    properties: {
      knownFacts: strings(0, 5),
      draftMessages: strings(1, 1),
      ...(withQuestions ? { suggestedNextQuestions: strings(2, 3) } : {}),
    },
    required: ['knownFacts', 'draftMessages', ...(withQuestions ? ['suggestedNextQuestions'] : [])],
  };
}

// ---------------------------------------------------------------------------
// Static fallbacks — used when no LLM is configured or any call fails
// ---------------------------------------------------------------------------

const FALLBACK_DRAFTS: Record<Agent, string[]> = {
  CLAIMS: [
    'Lamento lo que pasó. Para ayudarte rápido: ¿hubo heridos? ¿Cuándo y dónde fue el hecho?',
    '¿Podés mandarme fotos del daño y, si es auto, patente y compañía/numero de póliza?',
  ],
  POLICY_ANALYST: [
    'Perfecto. ¿Querés que revise una póliza puntual (PDF) o una duda de cobertura específica?',
    'Decime compañía y número de póliza, o pegá el texto relevante y lo analizo.',
  ],
  COMMERCIAL: [
    'Dale, te ayudo a cotizar. ¿Para qué tipo de seguro es (auto/hogar/vida) y en qué localidad?',
    'Para auto: pasame dominio, año/modelo y uso (particular/comercial).',
  ],
  SUPPORT: ['Entendido. Contame un poco más de lo que necesitás y te propongo el próximo paso.'],
  ADMIN: ['Entendido. ¿Qué acción necesitás realizar en el sistema?'],
};

const FALLBACK_QUESTIONS: Record<Agent, string[]> = {
  CLAIMS: ['¿Hubo heridos?', '¿Cuándo ocurrió?', '¿Dónde ocurrió?', '¿Tenés denuncia/presupuesto/fotos?'],
  COMMERCIAL: ['¿Qué producto buscás?', '¿Localidad?', '¿Datos mínimos del riesgo?'],
  POLICY_ANALYST: ['¿Qué cobertura querés validar?', '¿Compañía y número?', '¿Vigencia y suma asegurada?'],
  SUPPORT: ['¿Cuál es el objetivo?', '¿Qué datos ya tenés?', '¿Qué canal preferís (WhatsApp/Web)?'],
  ADMIN: ['¿Qué usuario o permiso necesitás gestionar?', '¿Es urgente?', '¿Tenés acceso actual al sistema?'],
};

// ---------------------------------------------------------------------------
// Provider abstraction
// ---------------------------------------------------------------------------

type ChatMessage = { role: string; content: string };

interface LlmCaller {
  /** `schema` constrains the output where the provider supports it (Ollama). */
  call(messages: ChatMessage[], schema: object): Promise<string>;
}

function makeOpenAiCaller(
  apiKey: string,
  modelName: string,
  temperature: number,
  maxTokens?: number,
): LlmCaller {
  const model = new ChatOpenAI({ openAIApiKey: apiKey, modelName, temperature, maxTokens });
  return {
    async call(messages) {
      const res = await model.invoke(messages);
      return typeof res.content === 'string' ? res.content.trim() : '';
    },
  };
}

function makeOllamaCaller(
  baseUrl: string,
  model: string,
  options: { temperature: number; num_predict: number },
): LlmCaller {
  const endpoint = `${baseUrl.replace(/\/$/, '')}/api/chat`;
  return {
    async call(messages, schema) {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          format: schema,
          // Keep the model loaded between messages: a cold start takes over a minute.
          keep_alive: process.env.OLLAMA_KEEP_ALIVE || '30m',
          // Same num_ctx on every call, otherwise Ollama reloads the model.
          options: { ...options, num_ctx: 4096 },
        }),
      });
      if (!res.ok) {
        throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
      }
      const data = (await res.json()) as { message?: { content?: string } };
      return data.message?.content?.trim() ?? '';
    },
  };
}

// Some models wrap JSON in markdown fences — strip them before parsing.
function stripJsonFences(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
}

/** Whole thread when available; otherwise the message as a single customer turn. */
function formatConversation(message: string, history: ConversationTurn[]): string {
  if (history.length === 0) return `ASEGURADO: ${message}`;
  return history.map((t) => `${t.speaker}: ${t.text}`).join('\n');
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly classifyCaller: LlmCaller | null = null;
  private readonly generateCaller: LlmCaller | null = null;

  constructor() {
    const ollamaBase = process.env.OLLAMA_BASE_URL?.trim() || null;
    const openAiKey = process.env.OPENAI_API_KEY?.trim() || null;

    if (ollamaBase) {
      const classifyModelName = process.env.ORCHESTRATOR_CLASSIFY_MODEL ?? 'llama3.2';
      const generateModelName = process.env.ORCHESTRATOR_GENERATE_MODEL ?? 'llama3.2';
      this.classifyCaller = makeOllamaCaller(ollamaBase, classifyModelName, { temperature: 0, num_predict: 60 });
      this.generateCaller = makeOllamaCaller(ollamaBase, generateModelName, { temperature: 0.3, num_predict: 400 });
      this.logger.log(
        `LlmService — provider: Ollama (${ollamaBase}), classify: ${classifyModelName}, generate: ${generateModelName}`,
      );
    } else if (openAiKey) {
      const classifyModelName = process.env.ORCHESTRATOR_CLASSIFY_MODEL ?? 'gpt-4o-mini';
      const generateModelName = process.env.ORCHESTRATOR_GENERATE_MODEL ?? 'gpt-4o';
      this.classifyCaller = makeOpenAiCaller(openAiKey, classifyModelName, 0);
      this.generateCaller = makeOpenAiCaller(openAiKey, generateModelName, 0.4, 600);
      this.logger.log(
        `LlmService — provider: OpenAI, classify: ${classifyModelName}, generate: ${generateModelName}`,
      );
    } else {
      this.logger.warn(
        'Ni OLLAMA_BASE_URL ni OPENAI_API_KEY configurados — LLM deshabilitado, se usa clasificación por keywords.',
      );
    }
  }

  // -------------------------------------------------------------------------
  // Keyword fallback (preserves the original intent classification logic)
  // -------------------------------------------------------------------------

  private classifyByKeywords(message: string): ClassifiedIntent {
    const n = message.trim().toLowerCase();

    const intent: ClassifiedIntent['intent'] =
      n.includes('siniestro') || n.includes('choque') || n.includes('robo')
        ? 'claim_intake'
        : n.includes('póliza') || n.includes('poliza') || n.includes('cobertura')
          ? 'policy_analysis'
          : n.includes('cotiz') || n.includes('precio') || n.includes('seguro')
            ? 'sales'
            : n.includes('usuario') || n.includes('admin')
              ? 'admin'
              : n.length > 0
                ? 'support'
                : 'unknown';

    return { intent, agent: AGENT_BY_INTENT[intent] };
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  async classifyIntent(message: string, history: ConversationTurn[] = []): Promise<ClassifiedIntent> {
    if (!this.classifyCaller) return this.classifyByKeywords(message);

    try {
      const conversation = formatConversation(message, history.slice(-6));
      const raw = await this.classifyCaller.call(
        [
          { role: 'system', content: CLASSIFY_SYSTEM },
          { role: 'user', content: `${conversation}\n\n¿Cuál es el tema?` },
        ],
        CLASSIFY_SCHEMA,
      );
      const text = stripJsonFences(raw);
      const parsed = JSON.parse(text) as { intent?: unknown };

      if (!VALID_INTENTS.has(parsed.intent as string)) {
        this.logger.warn(`LLM devolvió intent inesperado: ${text} — fallback a keywords`);
        return this.classifyByKeywords(message);
      }

      const intent = parsed.intent as ClassifiedIntent['intent'];
      return { intent, agent: AGENT_BY_INTENT[intent] };
    } catch (err) {
      this.logger.warn(`classifyIntent error: ${(err as Error).message} — fallback a keywords`);
      return this.classifyByKeywords(message);
    }
  }

  async generateResponse(
    message: string,
    agent: Agent,
    chunks: RetrievedChunk[],
    history: ConversationTurn[] = [],
  ): Promise<GeneratedResponse> {
    const withQuestions = history.length === 0;
    if (!this.generateCaller) {
      return {
        draftMessages: FALLBACK_DRAFTS[agent],
        suggestedNextQuestions: FALLBACK_QUESTIONS[agent],
      };
    }

    try {
      const contextBlock =
        chunks.length > 0
          ? `=== Contexto relevante ===\n${chunks
              .map((c, i) => `[${i + 1}] ${c.content}`)
              .join('\n\n')}\n=== Fin contexto ===\n\n`
          : '';

      const raw = await this.generateCaller.call(
        [
          { role: 'system', content: buildGenerateSystem(agent, withQuestions) },
          {
            role: 'user',
            content: `${contextBlock}Conversación:\n${formatConversation(message, history)}\n\nEscribí el próximo mensaje del PRODUCTOR.`,
          },
        ],
        buildGenerateSchema(withQuestions),
      );
      const text = stripJsonFences(raw);
      const parsed = JSON.parse(text) as {
        draftMessages?: unknown;
        suggestedNextQuestions?: unknown;
      };

      const draftMessages =
        Array.isArray(parsed.draftMessages) && parsed.draftMessages.length > 0
          ? (parsed.draftMessages as unknown[]).filter((m): m is string => typeof m === 'string')
          : FALLBACK_DRAFTS[agent];

      const suggestedNextQuestions =
        Array.isArray(parsed.suggestedNextQuestions) && parsed.suggestedNextQuestions.length > 0
          ? (parsed.suggestedNextQuestions as unknown[]).filter(
              (q): q is string => typeof q === 'string',
            )
          : FALLBACK_QUESTIONS[agent];

      return { draftMessages, suggestedNextQuestions };
    } catch (err) {
      this.logger.warn(
        `generateResponse error: ${(err as Error).message} — fallback a respuestas estáticas`,
      );
      return {
        draftMessages: FALLBACK_DRAFTS[agent],
        suggestedNextQuestions: FALLBACK_QUESTIONS[agent],
      };
    }
  }
}
