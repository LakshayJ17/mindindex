import { redirect } from "next/navigation";

export default async function WorkspaceHome({ params }) {
  const { workspaceId } = await params;
  redirect(`/w/${workspaceId}/chat`);
}
