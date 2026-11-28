import OpenAI from "openai";

// Must match the vector(1536) column in the database schema.
export const EMBEDDING_DIMENSIONS = 1536;

const PROVIDERS = {
  openai: {
    keyVar: "OPENAI_API_KEY",
    chatModel: "gpt-4o-mini",
    embeddingModel: "text-embedding-3-small",
  },
  gemini: {
    keyVar: "GEMINI_API_KEY",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    chatModel: "gemini-3.5-flash-lite",
    embeddingModel: "gemini-embedding-001",
  },
};

/** The provider's rate limit or quota ran out. `daily` means waiting a minute won't help. */
export class ProviderLimitError extends Error {
  constructor({ daily = false } = {}) {
    super(daily ? "The AI provider's daily quota is used up." : "The AI provider's rate limit was reached.");
    this.name = "ProviderLimitError";
    this.daily = daily;
  }
}

function resolveProvider() {
  const forced = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (forced && PROVIDERS[forced]) return forced;
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return null;
}

export function aiConfig() {
  const provider = resolveProvider();
  if (!provider) throw new Error("Set OPENAI_API_KEY or GEMINI_API_KEY. See .env.example.");
  const defaults = PROVIDERS[provider];
  const apiKey = process.env[defaults.keyVar];
  if (!apiKey) throw new Error(`AI_PROVIDER is ${provider} but ${defaults.keyVar} is not set.`);

  const embeddingModel = process.env.EMBEDDING_MODEL || defaults.embeddingModel;
  return {
    provider,
    apiKey,
    baseURL: defaults.baseURL,
    chatModel: process.env.CHAT_MODEL || defaults.chatModel,
    embeddingModel,
    // Stored with each document so search never mixes vectors from different models.
    embeddingId: `${provider}:${embeddingModel}`,
  };
}

/** The current embedding id, or null if no provider is configured. */
export function currentEmbeddingId() {
  try {
    return aiConfig().embeddingId;
  } catch {
    return null;
  }
}

let cachedClient;
let cachedClientKey;

function chatClient(config) {
  const key = `${config.provider}:${config.apiKey}`;
  if (!cachedClient || cachedClientKey !== key) {
    cachedClient = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseURL, maxRetries: 3 });
    cachedClientKey = key;
  }
  return cachedClient;
}

export function isProviderLimit(err) {
  return err?.status === 429 || err instanceof ProviderLimitError;
}

// Embeddings ------------------------------------------------------------------

/**
 * `purpose` is "document" for uploaded passages and "query" for questions.
 * Gemini uses it to tune the vectors for retrieval; OpenAI ignores it.
 */
export async function embedTexts(texts, { purpose = "document", signal } = {}) {
  const config = aiConfig();
  const vectors =
    config.provider === "gemini"
      ? await embedWithGemini(config, texts, purpose, signal)
      : await embedWithOpenAI(config, texts, signal);

  for (const vector of vectors) {
    if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Embedding model returned ${vector?.length} dimensions; the database expects ${EMBEDDING_DIMENSIONS}.`
      );
    }
  }
  return vectors;
}

async function embedWithOpenAI(config, texts, signal) {
  const vectors = [];
  for (let i = 0; i < texts.length; i += 96) {
    try {
      const res = await chatClient(config).embeddings.create(
        {
          model: config.embeddingModel,
          input: texts.slice(i, i + 96),
          dimensions: EMBEDDING_DIMENSIONS,
        },
        { signal }
      );
      for (const item of [...res.data].sort((a, b) => a.index - b.index)) vectors.push(item.embedding);
    } catch (err) {
      if (isProviderLimit(err)) throw new ProviderLimitError();
      throw err;
    }
  }
  return vectors;
}

// Gemini's OpenAI-compatible endpoint doesn't document a `dimensions` option,
// so embeddings use the native API, which supports outputDimensionality.
// The free tier allows roughly 30k tokens a minute, so batches stay small and
// a 429 waits as long as Gemini asks, within an overall budget per call.
const GEMINI_BATCH = 40;
const GEMINI_WAIT_BUDGET_MS = 150_000;
const GEMINI_MAX_WAIT_MS = 65_000;

async function embedWithGemini(config, texts, purpose, signal) {
  const deadline = Date.now() + GEMINI_WAIT_BUDGET_MS;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    config.embeddingModel
  )}:batchEmbedContents`;
  const taskType = purpose === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT";

  const vectors = [];
  for (let i = 0; i < texts.length; i += GEMINI_BATCH) {
    const body = JSON.stringify({
      requests: texts.slice(i, i + GEMINI_BATCH).map((text) => ({
        model: `models/${config.embeddingModel}`,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: EMBEDDING_DIMENSIONS,
      })),
    });

    const data = await postWithRetry(url, config.apiKey, body, signal, deadline);
    if (!Array.isArray(data?.embeddings)) throw new Error("Unexpected response from Gemini embeddings");
    for (const embedding of data.embeddings) vectors.push(normalize(embedding.values));
  }
  return vectors;
}

async function postWithRetry(url, apiKey, body, signal, deadline) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body,
      signal,
    });
    if (res.ok) return res.json();

    const retryable = res.status === 429 || res.status >= 500;
    const error = retryable ? await res.json().catch(() => null) : null;
    if (res.status === 429 && isDailyQuota(error)) throw new ProviderLimitError({ daily: true });

    const delay = Math.min(
      retryDelayMs(res, error) ?? Math.min(2000 * 2 ** (attempt - 1), 30_000),
      GEMINI_MAX_WAIT_MS
    );
    if (!retryable || Date.now() + delay > deadline) {
      if (res.status === 429) throw new ProviderLimitError();
      throw new Error(`Gemini embeddings failed with status ${res.status}`);
    }
    await sleep(delay + Math.random() * 500, signal);
  }
}

// Gemini puts the wait in a RetryInfo detail ("retryDelay": "34s"), not a header.
function retryDelayMs(res, error) {
  const header = Number(res.headers.get("retry-after"));
  if (header > 0) return header * 1000;
  for (const detail of error?.error?.details ?? []) {
    const match = /^(\d+(?:\.\d+)?)s$/.exec(detail?.retryDelay ?? "");
    if (match) return Math.ceil(Number(match[1]) * 1000);
  }
  return null;
}

// A per-day quota won't recover by waiting, so stop straight away.
function isDailyQuota(error) {
  return (error?.error?.details ?? []).some((detail) =>
    (detail?.violations ?? []).some((v) => /PerDay/i.test(`${v?.quotaId ?? ""} ${v?.quotaMetric ?? ""}`))
  );
}

// gemini-embedding-001 only pre-normalizes its full 3072-dimension output.
function normalize(values) {
  if (!Array.isArray(values)) return values;
  const norm = Math.hypot(...values);
  return norm > 0 ? values.map((v) => v / norm) : values;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true }
    );
  });
}

// Chat ------------------------------------------------------------------------

const MAX_ANSWER_TOKENS = 1500;

/** Streams answer text. Both providers go through the OpenAI SDK. */
export async function* streamChat(messages, { signal } = {}) {
  const config = aiConfig();
  const params = { model: config.chatModel, stream: true, messages };

  if (config.provider === "openai") {
    params.temperature = 0.2;
    params.max_completion_tokens = MAX_ANSWER_TOKENS;
  } else {
    // Gemini counts thinking tokens toward the limit, so leave headroom, and
    // keep its default temperature, which Google recommends for Gemini 3+.
    params.max_tokens = MAX_ANSWER_TOKENS * 3;
  }

  let stream;
  try {
    stream = await chatClient(config).chat.completions.create(params, { signal });
  } catch (err) {
    if (isProviderLimit(err)) throw new ProviderLimitError();
    throw err;
  }
  for await (const chunk of stream) {
    const text = chunk.choices[0]?.delta?.content;
    if (text) yield text;
  }
}
