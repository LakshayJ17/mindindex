import { openLastWorkspace } from "@/lib/last-workspace";

export default async function UploadRedirect({ searchParams }) {
  await openLastWorkspace("upload", await searchParams);
}
