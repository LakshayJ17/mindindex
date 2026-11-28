import { openLastWorkspace } from "@/lib/last-workspace";

// Old links and the default after sign-in land here.
export default async function ChatRedirect({ searchParams }) {
  await openLastWorkspace("chat", await searchParams);
}
