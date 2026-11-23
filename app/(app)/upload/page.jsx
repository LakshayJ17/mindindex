import { redirect } from "next/navigation";
import Library from "@/components/upload/Library";
import UploadForm from "@/components/upload/UploadForm";
import { currentEmbeddingId } from "@/lib/ai";
import { getLibrary } from "@/lib/data";
import { getSession } from "@/lib/supabase/server";

export const metadata = { title: "Upload" };

export default async function UploadPage() {
  const { supabase, user } = await getSession();
  if (!user) redirect("/login?next=/upload");

  let projects = [];
  let loadError = false;
  try {
    projects = await getLibrary(supabase, user.id, currentEmbeddingId());
  } catch (err) {
    console.error("LIBRARY LOAD ERROR:", err);
    loadError = true;
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
        <section aria-labelledby="upload-heading" className="animate-reveal">
          <p className="eyebrow">Upload</p>
          <h1
            id="upload-heading"
            className="mt-3 font-serif text-4xl leading-[1.05] tracking-[-0.015em] sm:text-5xl"
          >
            Add to your index
          </h1>
          <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-fg-muted">
            Each file is split into passages and embedded so you can ask questions about it. Group
            related files into a project to search them together.
          </p>
          <UploadForm projects={projects.map((p) => p.name)} />
        </section>

        <Library projects={projects} loadError={loadError} />
      </div>
    </div>
  );
}
