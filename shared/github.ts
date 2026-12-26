/** Public github.com links that get a card under a message (web/features/link-preview). */

export type GithubKind = "repo" | "pull" | "issues" | "commit";

export type GithubRef = {
  kind: GithubKind;
  owner: string;
  repo: string;
  /** Pull request or issue number. */
  n?: number;
  /** Commit SHA, 7 to 40 hex characters. */
  sha?: string;
  /** Canonical https://github.com URL of this item. */
  href: string;
};

/** At most this many GitHub cards under one message. */
export const MAX_GITHUB_CARDS = 2;

const RESERVED_OWNER =
  /^(orgs|settings|features|marketplace|sponsors|apps|topics|login|signup|notifications|pulls|issues|search|about|pricing|enterprise|security|readme|collections|events|sponsors|organizations|account|new|codespaces|copilot|mcp)$/i;

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const SHA = /^[0-9a-f]{7,40}$/i;
const NUMBER = /^[1-9]\d{0,9}$/;

const HREF =
  /^https:\/\/github\.com\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:\/(pull|issues|commit)\/([A-Za-z0-9]+))?(?:[/?#].*)?$/i;

const IN_TEXT = /https:\/\/github\.com\/[^\s<>"'\\)]+/gi;

function cleanRepo(name: string): string {
  return name.replace(/\.git$/i, "");
}

/** The canonical URL of a parsed GitHub item. */
export function githubHref(ref: GithubRef): string {
  const base = `https://github.com/${ref.owner}/${ref.repo}`;
  if (ref.kind === "pull") return `${base}/pull/${ref.n}`;
  if (ref.kind === "issues") return `${base}/issues/${ref.n}`;
  if (ref.kind === "commit") return `${base}/commit/${ref.sha}`;
  return base;
}

/** A public github.com URL as a card key, or null when it is not a repo, pull, issue or commit. */
export function parseGithubHref(raw: string): GithubRef | null {
  const trimmed = raw.trim().replace(/[.,;:!?]+$/g, "");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return null;
  if (url.hostname !== "github.com") return null;
  const match = HREF.exec(
    `${url.origin}${url.pathname}${url.search}${url.hash}`,
  );
  if (!match) return null;
  const owner = match[1]!;
  const repo = cleanRepo(match[2]!);
  if (!OWNER.test(owner) || RESERVED_OWNER.test(owner)) return null;
  if (!REPO.test(repo) || repo === "." || repo === "..") return null;
  const section = match[3]?.toLowerCase();
  const id = match[4];
  if (!section) {
    const ref: GithubRef = { kind: "repo", owner, repo, href: "" };
    ref.href = githubHref(ref);
    return ref;
  }
  if (!id) return null;
  if (section === "commit") {
    if (!SHA.test(id)) return null;
    const ref: GithubRef = {
      kind: "commit",
      owner,
      repo,
      sha: id.toLowerCase(),
      href: "",
    };
    ref.href = githubHref(ref);
    return ref;
  }
  if (!NUMBER.test(id)) return null;
  const n = Number(id);
  if (!Number.isSafeInteger(n)) return null;
  const ref: GithubRef = {
    kind: section === "pull" ? "pull" : "issues",
    owner,
    repo,
    n,
    href: "",
  };
  ref.href = githubHref(ref);
  return ref;
}

/** The GitHub items that the text links to, in order, without repeats. */
export function githubRefs(text: string, max = MAX_GITHUB_CARDS): GithubRef[] {
  const refs: GithubRef[] = [];
  for (const match of text.matchAll(IN_TEXT)) {
    const ref = parseGithubHref(match[0]!);
    if (!ref) continue;
    if (refs.some((known) => known.href === ref.href)) continue;
    refs.push(ref);
    if (refs.length >= max) break;
  }
  return refs;
}
