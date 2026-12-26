// Reads one public GitHub repo, pull request, issue or commit for the card under a message that links to it
// (web/features/link-preview). The source is GitHub's public REST API, with no token: deco.chat stores no GitHub
// credential for this. Private repos answer 404. Cloudflare's cache keeps each answer for an hour.
import * as z from "zod/mini";
import { parseGithubHref, type GithubRef } from "../shared/github";
import type { GithubResult } from "../shared/schemas";

const AVATAR_HOST = "avatars.githubusercontent.com";
const TEXT_MAX = 180;
const TITLE_MAX = 140;

const User = z.object({
  login: z.optional(z.string()),
  avatar_url: z.optional(z.string()),
});
const Repo = z.object({
  full_name: z.string(),
  description: z.nullable(z.string()),
  private: z.boolean(),
  stargazers_count: z.number(),
  language: z.nullable(z.string()),
  html_url: z.string(),
  owner: User,
});
const Pull = z.object({
  title: z.string(),
  body: z.nullable(z.string()),
  state: z.string(),
  draft: z.optional(z.boolean()),
  merged: z.optional(z.boolean()),
  html_url: z.string(),
  number: z.number(),
  additions: z.optional(z.number()),
  deletions: z.optional(z.number()),
  changed_files: z.optional(z.number()),
  comments: z.optional(z.number()),
  commits: z.optional(z.number()),
  user: z.nullable(User),
  head: z.optional(z.object({ ref: z.string() })),
  base: z.optional(z.object({ ref: z.string() })),
});
const Issue = z.object({
  title: z.string(),
  body: z.nullable(z.string()),
  state: z.string(),
  html_url: z.string(),
  number: z.number(),
  comments: z.optional(z.number()),
  user: z.nullable(User),
  pull_request: z.optional(z.unknown()),
});
const Commit = z.object({
  sha: z.string(),
  html_url: z.string(),
  commit: z.object({
    message: z.string(),
    author: z.optional(z.nullable(z.object({ name: z.optional(z.string()) }))),
  }),
  author: z.nullable(User),
  stats: z.optional(
    z.object({
      additions: z.optional(z.number()),
      deletions: z.optional(z.number()),
      total: z.optional(z.number()),
    }),
  ),
  files: z.optional(z.array(z.unknown())),
});

const HEADERS = {
  accept: "application/vnd.github+json",
  "user-agent": "deco.chat",
  "x-github-api-version": "2022-11-28",
};

function clip(text: string, max: number): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+(.+?)\s*$/gm, (_, heading: string) =>
      /[.!?…]$/.test(heading) ? heading : `${heading}.`,
    )
    .replace(/[*_~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function avatar(url: unknown): string {
  if (typeof url !== "string" || url.length > 2048) return "";
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== "https:" ||
      parsed.hostname !== AVATAR_HOST ||
      parsed.username ||
      parsed.password
    )
      return "";
    parsed.searchParams.set("s", "64");
    return parsed.href;
  } catch {
    return "";
  }
}

function login(
  user: z.infer<typeof User> | null | undefined,
  fallback: string,
): string {
  const name = user?.login?.trim();
  return name && name.length <= 39 ? name : fallback;
}

async function gh(
  path: string,
  fetcher: typeof fetch,
): Promise<unknown | null> {
  try {
    const res = await fetcher(`https://api.github.com${path}`, {
      headers: HEADERS,
      redirect: "manual",
      cf: { cacheTtl: 3600, cacheEverything: true },
    } as RequestInit);
    if (!res.ok) return null;
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > 1_000_000) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function repoCard(raw: unknown, ref: GithubRef): GithubResult | null {
  const r = Repo.safeParse(raw);
  if (!r.success || r.data.private) return null;
  const owner = ref.owner,
    repo = ref.repo;
  return {
    kind: "repo",
    href: ref.href,
    title: `${owner}/${repo}`,
    description: clip(r.data.description ?? "", TEXT_MAX),
    owner,
    repo,
    author: login(r.data.owner, owner),
    avatar: avatar(r.data.owner.avatar_url),
    stars: r.data.stargazers_count,
    language: r.data.language ?? undefined,
  };
}

function pullCard(raw: unknown, ref: GithubRef): GithubResult | null {
  const r = Pull.safeParse(raw);
  if (!r.success) return null;
  const p = r.data;
  const state = p.merged
    ? "merged"
    : p.draft && p.state === "open"
      ? "draft"
      : p.state === "closed"
        ? "closed"
        : "open";
  return {
    kind: "pull",
    href: ref.href,
    title: clip(p.title, TITLE_MAX),
    description: clip(p.body ?? "", TEXT_MAX),
    owner: ref.owner,
    repo: ref.repo,
    author: login(p.user, ref.owner),
    avatar: avatar(p.user?.avatar_url),
    state,
    number: p.number,
    additions: p.additions,
    deletions: p.deletions,
    changedFiles: p.changed_files,
    comments: p.comments,
    commits: p.commits,
    head: p.head?.ref,
    base: p.base?.ref,
  };
}

function issueCard(raw: unknown, ref: GithubRef): GithubResult | null {
  const r = Issue.safeParse(raw);
  if (!r.success) return null;
  const issue = r.data;
  return {
    kind: "issues",
    href: ref.href,
    title: clip(issue.title, TITLE_MAX),
    description: clip(issue.body ?? "", TEXT_MAX),
    owner: ref.owner,
    repo: ref.repo,
    author: login(issue.user, ref.owner),
    avatar: avatar(issue.user?.avatar_url),
    state: issue.state === "closed" ? "closed" : "open",
    number: issue.number,
    comments: issue.comments,
  };
}

function commitCard(raw: unknown, ref: GithubRef): GithubResult | null {
  const r = Commit.safeParse(raw);
  if (!r.success) return null;
  const c = r.data;
  const first = c.commit.message.split("\n")[0] ?? c.sha;
  return {
    kind: "commit",
    href: ref.href,
    title: clip(first, TITLE_MAX),
    description: clip(
      c.commit.message.split("\n").slice(1).join(" "),
      TEXT_MAX,
    ),
    owner: ref.owner,
    repo: ref.repo,
    author: login(c.author, c.commit.author?.name?.trim() || ref.owner),
    avatar: avatar(c.author?.avatar_url),
    sha: c.sha,
    additions: c.stats?.additions,
    deletions: c.stats?.deletions,
    changedFiles: c.files?.length,
  };
}

/** Null when GitHub has no public item for this link, or does not answer. */
export async function readGithub(
  href: string,
  fetcher: typeof fetch = fetch,
): Promise<GithubResult | null> {
  const ref = parseGithubHref(href);
  if (!ref) return null;
  const root = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
  if (ref.kind === "repo") return repoCard(await gh(root, fetcher), ref);
  if (ref.kind === "pull")
    return pullCard(await gh(`${root}/pulls/${ref.n}`, fetcher), ref);
  if (ref.kind === "commit")
    return commitCard(await gh(`${root}/commits/${ref.sha}`, fetcher), ref);
  const issue = await gh(`${root}/issues/${ref.n}`, fetcher);
  const parsed = Issue.safeParse(issue);
  // GitHub numbers issues and pull requests in one sequence. An /issues/N URL can be a pull request.
  if (parsed.success && parsed.data.pull_request)
    return pullCard(await gh(`${root}/pulls/${ref.n}`, fetcher), {
      ...ref,
      kind: "pull",
      href: `https://github.com/${ref.owner}/${ref.repo}/pull/${ref.n}`,
    });
  return issueCard(issue, ref);
}
