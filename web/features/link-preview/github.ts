// GitHub items that a message links to, and their cards (GithubCard.svelte). The server reads each public item
// from GitHub's REST API (GET /api/github); this module asks once for each href in the page.
import { client } from "../../lib/client/api";
import { GithubResult } from "../../../shared/schemas";
import { githubRefs, type GithubRef } from "../../../shared/github";

export { githubRefs, type GithubRef };

type Load = (href: string) => Promise<GithubResult | null>;
const fromServer: Load = async (href) => {
  const res = await client("/").api.github.$get({ query: { href } });
  if (res.status === 429) throw new Error("rate limited");
  if (!res.ok) return null;
  const r = GithubResult.safeParse(await res.json());
  return r.success ? r.data : null;
};

/** One request for each href. A failure that can pass (rate limit, network) is not kept, so the next view asks again. */
export function createGithubLoader(load: Load = fromServer) {
  const cache = new Map<string, Promise<GithubResult | null>>();
  return (href: string) => {
    const known = cache.get(href);
    if (known) return known;
    const next = load(href).catch(() => {
      cache.delete(href);
      return null;
    });
    cache.set(href, next);
    return next;
  };
}
export const loadGithub = createGithubLoader();
