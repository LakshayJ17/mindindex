import { MAX_UPLOAD_BYTES } from "@/lib/constants";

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
export const SITE_TITLE = "MindIndex: answers from your documents, with the source to prove it";
export const SITE_DESCRIPTION =
  "Upload your PDFs, Word files and slide decks, then ask anything in your own words. MindIndex answers only from your files and shows the exact page each answer came from.";

const MAX_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

const FEATURES = [
  "Ask questions about your PDF, Word, PowerPoint, text and Markdown files in your own words",
  "Every answer shows which file and page or slide it came from; click a source to read the original text",
  "Tells you when the answer isn't in your files instead of guessing",
  "Understands what you mean, even when you use different words than the document",
  "Saved chats you can reopen, with follow-up questions that remember what you asked",
  "Answers appear as they're written; stop one at any moment, or copy it in one click",
  "Shared spaces for your team, with owner, admin, member and viewer roles",
  "Invite people with a link or QR code that expires, with optional approval",
  "Optionally let colleagues with a verified company email join without an invite",
  "Your chats stay private to you, and admins see a log of who did what",
  "Each team's files are walled off from every other team",
];

export const FAQ = [
  {
    question: "What is MindIndex?",
    answer:
      "MindIndex lets you ask questions about your own documents and get answers in seconds. Upload PDFs, Word files, PowerPoint slides or text files, then ask anything in your own words, the way you would ask a colleague. It answers only from your files and shows the exact page or slide each answer came from.",
  },
  {
    question: "Which files can I upload?",
    answer: `PDF, Word (.docx), PowerPoint (.pptx), plain text (.txt) and Markdown (.md), up to ${MAX_MB} MB each. MindIndex reads the text inside a file, so a scanned page saved as a picture won't work until it's turned into text. Most scanner and PDF apps can do this (it's often called OCR).`,
  },
  {
    question: "Does MindIndex make things up?",
    answer:
      "It's built not to. It answers only from what's in your files, not from the internet or its own general knowledge. If your files don't cover the question, it tells you it couldn't find the answer. Every answer shows its sources, so you can check them yourself.",
  },
  {
    question: "Can my whole team use it?",
    answer:
      "Yes. Each team gets its own shared space, called a workspace. Everyone in it can ask questions about the team's files, while each person's chats stay private. There are four roles: owner, admin, member (can add files) and viewer (can only ask questions).",
  },
  {
    question: "How do people join?",
    answer:
      "An admin shares an invite link or QR code. It stops working after 1, 7 or 30 days, and the admin can choose to approve each person before they get in. Owners can also let anyone with a verified email at their company join without an invite.",
  },
  {
    question: "Can other teams see our files?",
    answer:
      "No. Each workspace is sealed off inside the database itself, so no other team can see your files, chats or activity, even by mistake. Your sign-in is stored securely in your browser.",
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
