import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Chat history is stored with the user's own token, so a user could write
// made-up "assistant" turns through the API and replay them to steer the model.
// The server signs every message it saves, and only signed messages go back
// into the prompt. Without HISTORY_SIGNING_SECRET the key is derived from the
// AI key, so changing that key simply drops older history from the context.
function signingKey() {
  const secret =
    process.env.HISTORY_SIGNING_SECRET || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || "";
  return createHash("sha256").update(`mindindex-history:${secret}`).digest();
}

export function signMessage({ workspaceId, userId, project, role, content }) {
  return createHmac("sha256", signingKey())
    .update(JSON.stringify([workspaceId, userId, project, role, content]))
    .digest("base64url");
}

export function isSignedMessage(message, { workspaceId, userId, project }) {
  if (typeof message.signature !== "string" || !message.signature) return false;
  const expected = Buffer.from(
    signMessage({ workspaceId, userId, project, role: message.role, content: message.content })
  );
  const actual = Buffer.from(message.signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
