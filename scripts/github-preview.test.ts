// The GitHub card under a message: URL parse, public API mapping, and the loader cache.
import { describe, expect, test } from "bun:test";
import { githubRefs, parseGithubHref } from "../shared/github";
import { readGithub } from "../src/github";
import { createGithubLoader } from "../web/features/link-preview/github";
import type { GithubResult } from "../shared/schemas";

describe("parseGithubHref", () => {
  test("reads a repo, a pull request, an issue and a commit", () => {
    expect(parseGithubHref("https://github.com/decocms/chat")).toEqual({
      kind: "repo",
      owner: "decocms",
      repo: "chat",
      href: "https://github.com/decocms/chat",
    });
    expect(
      parseGithubHref("https://github.com/decocms/chat/pull/1690/files"),
    ).toMatchObject({ kind: "pull", n: 1690 });
    expect(
      parseGithubHref("https://github.com/decocms/chat/issues/12"),
    ).toMatchObject({ kind: "issues", n: 12 });
    expect(
      parseGithubHref(
        "https://github.com/decocms/chat/commit/b1f760d6a6ec580b0252ff072eb7492c1baae4df",
      ),
    ).toMatchObject({
      kind: "commit",
      sha: "b1f760d6a6ec580b0252ff072eb7492c1baae4df",
    });
  });

  test("refuses another host, a reserved owner and a bad number", () => {
    expect(parseGithubHref("https://gist.github.com/decocms/chat")).toBeNull();
    expect(parseGithubHref("https://github.com/settings/profile")).toBeNull();
    expect(
      parseGithubHref("https://github.com/decocms/chat/pull/0"),
    ).toBeNull();
    expect(parseGithubHref("http://github.com/decocms/chat")).toBeNull();
  });
});

describe("githubRefs", () => {
  test("keeps order, drops repeats, and stops at two", () => {
    const text = [
      "veja https://github.com/decocms/chat/pull/1.",
      "de novo https://github.com/decocms/chat/pull/1",
      "e https://github.com/decocms/chat/issues/2",
      "e https://github.com/decocms/chat",
    ].join(" ");
    expect(githubRefs(text).map((r) => r.href)).toEqual([
      "https://github.com/decocms/chat/pull/1",
      "https://github.com/decocms/chat/issues/2",
    ]);
  });
});

const pull = {
  title: "Enrich the GitHub card",
  body: "## Problem\nShows the `lines` that the pull request changes.",
  state: "open",
  draft: false,
  merged: false,
  html_url: "https://github.com/decocms/chat/pull/9",
  number: 9,
  additions: 120,
  deletions: 34,
  changed_files: 8,
  comments: 2,
  commits: 3,
  user: {
    login: "ana",
    avatar_url: "https://avatars.githubusercontent.com/u/1?v=4",
  },
  head: { ref: "feat/card" },
  base: { ref: "main" },
};

describe("readGithub", () => {
  test("maps a public pull request, including the line counts", async () => {
    const fetcher = (async (input: RequestInfo | URL) => {
      expect(String(input)).toBe(
        "https://api.github.com/repos/decocms/chat/pulls/9",
      );
      return Response.json(pull);
    }) as typeof fetch;
    const card = await readGithub(
      "https://github.com/decocms/chat/pull/9",
      fetcher,
    );
    expect(card).toMatchObject({
      kind: "pull",
      title: "Enrich the GitHub card",
      author: "ana",
      additions: 120,
      deletions: 34,
      changedFiles: 8,
      state: "open",
    });
    expect(card?.description).toBe(
      "Problem. Shows the lines that the pull request changes.",
    );
    expect(
      card?.avatar.startsWith("https://avatars.githubusercontent.com/"),
    ).toBe(true);
  });

  test("reads a pull request when the link uses /issues/", async () => {
    const calls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/issues/9"))
        return Response.json({
          title: pull.title,
          body: pull.body,
          state: "open",
          html_url: "https://github.com/decocms/chat/issues/9",
          number: 9,
          comments: 2,
          user: pull.user,
          pull_request: {
            url: "https://api.github.com/repos/decocms/chat/pulls/9",
          },
        });
      return Response.json(pull);
    }) as typeof fetch;
    const card = await readGithub(
      "https://github.com/decocms/chat/issues/9",
      fetcher,
    );
    expect(card?.kind).toBe("pull");
    expect(card?.additions).toBe(120);
    expect(calls).toEqual([
      "https://api.github.com/repos/decocms/chat/issues/9",
      "https://api.github.com/repos/decocms/chat/pulls/9",
    ]);
  });

  test("drops a private repo and an avatar on another host", async () => {
    const fetcher = (async () =>
      Response.json({
        full_name: "acme/secret",
        description: "no",
        private: true,
        stargazers_count: 1,
        language: "TypeScript",
        html_url: "https://github.com/acme/secret",
        owner: {
          login: "acme",
          avatar_url: "https://evil.example/a.png",
        },
      })) as typeof fetch;
    expect(
      await readGithub("https://github.com/acme/secret", fetcher),
    ).toBeNull();
  });

  test("returns null when GitHub answers 404", async () => {
    const fetcher = (async () =>
      new Response("no", { status: 404 })) as typeof fetch;
    expect(
      await readGithub("https://github.com/decocms/chat/pull/9", fetcher),
    ).toBeNull();
  });
});

describe("createGithubLoader", () => {
  test("asks once for each href and retries after a rate limit", async () => {
    let n = 0;
    const load = createGithubLoader(async () => {
      n += 1;
      if (n === 1) throw new Error("rate limited");
      return { href: "https://github.com/decocms/chat" } as GithubResult;
    });
    expect(await load("https://github.com/decocms/chat")).toBeNull();
    expect(await load("https://github.com/decocms/chat")).toMatchObject({
      href: "https://github.com/decocms/chat",
    });
    expect(await load("https://github.com/decocms/chat")).toMatchObject({
      href: "https://github.com/decocms/chat",
    });
    expect(n).toBe(2);
  });
});
