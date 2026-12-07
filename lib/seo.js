import { FORMAT_LABELS, MAX_UPLOAD_BYTES } from "@/lib/constants";

// What search engines and AI assistants read about MindIndex. The landing page,
// its structured data and /llms.txt all use these, so they always agree. Keep
// every claim true to what the app does.

function resolveSiteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  // Set by Vercel: the project's production domain, preferring a custom one.
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

export const SITE_URL = resolveSiteUrl();
export const SITE_NAME = "MindIndex";
export const SITE_TITLE = "MindIndex: cited AI answers from your team's documents";
export const SITE_DESCRIPTION =
  "Upload PDFs, Word files and slide decks, then ask questions in plain language. MindIndex answers only from your documents and cites every passage.";

const MAX_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

const FEATURES = [
  `Ask questions about ${FORMAT_LABELS.join(", ")} files in plain language`,
  "Every answer cites the passages it used, with page or slide numbers; click one to read it",
  "Says when the answer isn't in your documents instead of guessing",
  "Searches by meaning across every file in a project, not just keywords",
  "Saved conversations you can reopen, with follow-up questions that remember the chat",
  "Answers stream in as they're written, with a Stop button and clean Copy",
  "Team workspaces with owner, admin, member and viewer roles",
  "Invite links and QR codes with expiry, use limits and admin approval",
  "Optional joining for anyone with a verified company email",
  "Private chat history for each person, and an activity log for admins",
  "Workspaces kept apart by database row-level security",
];

export const FAQ = [
  {
    question: "What is MindIndex?",
    answer:
      "MindIndex is an AI document search tool for teams. You upload PDFs, Word documents, PowerPoint decks, text and Markdown files, then ask questions in plain language. It answers from those files only and cites the exact passages, with page or slide numbers.",
  },
  {
    question: "Who is MindIndex for?",
    answer:
      "Teams whose answers live in documents: support teams with policies and help articles, operations and HR with handbooks and procedures, sales with product sheets and decks, and consultants with client files.",
  },
  {
    question: "Which file types does it support?",
    answer: `PDF, Word (.docx), PowerPoint (.pptx), plain text (.txt) and Markdown (.md), up to ${MAX_MB} MB per file. MindIndex reads text, so scanned PDFs need to be run through OCR first.`,
  },
  {
    question: "Does MindIndex make things up?",
    answer:
      "It is instructed to answer only from passages found in your documents and never from outside knowledge. When the answer isn't there, it says it couldn't find it. Every answer lists its sources, so you can check them.",
  },
  {
    question: "How is it different from file search or a general AI chatbot?",
    answer:
      "File search matches keywords and leaves the reading to you. A general chatbot answers from its training data. MindIndex searches your files by meaning, writes the answer, and shows which passages it came from.",
  },
  {
    question: "How do teams work together in MindIndex?",
    answer:
      "Each team gets its own workspace. Everyone in a workspace can search its documents, while each person's chat history stays private. Owners and admins manage people with four roles: owner, admin, member (can upload) and viewer (can only ask).",
  },
  {
    question: "Can I come back to earlier conversations?",
    answer:
      "Yes. Each chat is saved in a sidebar, where you can reopen it to ask follow-up questions or delete it. Follow-ups understand the earlier messages, so you can ask \"and for part-timers?\" without repeating yourself. Chats are private: teammates and workspace admins can't read them.",
  },
  {
    question: "How do people join a workspace?",
    answer:
      "Admins share an invite link or QR code that expires after 1, 7 or 30 days and can require approval for each person. Owners can also let anyone with a verified email at their company's domain join without an invite.",
  },
  {
    question: "Are our documents kept separate from other teams?",
    answer:
      "Yes. The database itself enforces access with row-level security, so one workspace can never read another's documents, chats or activity. Sign-in sessions are kept in secure, HttpOnly cookies.",
  },
  {
    question: "Are there any limits?",
    answer: `Files can be up to ${MAX_MB} MB and questions up to 2,000 characters. A workspace holds up to 300 documents and 50 people, and you can own up to 3 workspaces. Each person also has a daily AI allowance, shared by questions and uploads, that resets at midnight UTC. If you reach it, MindIndex tells you, and you can carry on the next day.`,
  },
  {
    question: "How do I get started?",
    answer:
      "Create an account with your email or Google, create a workspace, upload a few files and ask your first question once they're indexed.",
  },
];

/** Structured data for the home page, built from the same facts the page shows. */
export function homeJsonLd() {
  const organization = {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/icon.svg`,
  };
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization,
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        url: SITE_URL,
        description: SITE_DESCRIPTION,
        publisher: { "@id": organization["@id"] },
        inLanguage: "en",
      },
      {
        "@type": "WebApplication",
        "@id": `${SITE_URL}/#app`,
        name: SITE_NAME,
        url: SITE_URL,
        description: SITE_DESCRIPTION,
        applicationCategory: "BusinessApplication",
        applicationSubCategory: "AI document search",
        operatingSystem: "Any (web browser)",
        browserRequirements: "Requires a modern web browser with JavaScript enabled.",
        featureList: FEATURES,
        publisher: { "@id": organization["@id"] },
      },
      {
        "@type": "FAQPage",
        "@id": `${SITE_URL}/#faq`,
        mainEntity: FAQ.map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    ],
  };
}

/** Plain-text summary for AI assistants, served at /llms.txt (see llmstxt.org). */
export function llmsText() {
  return [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "MindIndex is a web app for teams. It indexes uploaded documents and answers questions about them, citing the passages each answer came from. If the documents don't contain the answer, it says so rather than guessing.",
    "",
    "## Features",
    "",
    ...FEATURES.map((f) => `- ${f}`),
    "",
    "## Frequently asked questions",
    "",
    ...FAQ.flatMap(({ question, answer }) => [`### ${question}`, "", answer, ""]),
    "## Links",
    "",
    `- [Home](${SITE_URL}/): what MindIndex does and how it works`,
    `- [Create an account](${SITE_URL}/login?mode=signup)`,
    `- [Sign in](${SITE_URL}/login)`,
    "",
  ].join("\n");
}
