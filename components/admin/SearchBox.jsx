import { Search } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { fieldClass } from "@/components/workspaces/FormStatus";

/** A plain GET form, so the search is in the URL and works without JavaScript. */
export default function SearchBox({ action, query, placeholder }) {
  return (
    <form action={action} role="search" className="mb-6 flex gap-2">
      <label htmlFor="admin-search" className="sr-only">
        Search
      </label>
      <input
        id="admin-search"
        name="q"
        defaultValue={query}
        placeholder={placeholder}
        maxLength={200}
        autoComplete="off"
        spellCheck={false}
        className={fieldClass}
      />
      <button type="submit" className={buttonClass({ variant: "secondary" })}>
        <Search className="size-4" aria-hidden="true" />
        Search
      </button>
    </form>
  );
}
