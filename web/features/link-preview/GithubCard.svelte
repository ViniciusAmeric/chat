<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { GithubResult } from "../../../shared/schemas";
  import { loadGithub } from "./github";
  /**
   * The card of a public GitHub repo, pull request, issue or commit under a message that links to it: the author's
   * picture, the title, the state, and for a pull request or a commit the lines added and removed. Nothing shows
   * until the item arrives, and nothing shows when GitHub has no public item: the link in the message stays.
   */
  let {
    href,
    vb,
    load = loadGithub,
  }: {
    href: string;
    vb: ChatBridge;
    load?: (href: string) => Promise<GithubResult | null>;
  } = $props();
  const n = (value: number) => value.toLocaleString(vb.locale);
  function kindLabel(card: GithubResult) {
    return card.kind === "pull"
      ? vb.t("Pull request")
      : card.kind === "issues"
        ? vb.t("Issue")
        : card.kind === "commit"
          ? vb.t("Commit")
          : vb.t("Repositório");
  }
  function stateLabel(card: GithubResult) {
    return card.state === "merged"
      ? vb.t("Mesclado")
      : card.state === "draft"
        ? vb.t("Rascunho")
        : card.state === "closed"
          ? vb.t("Fechado")
          : card.state === "open"
            ? vb.t("Aberto")
            : "";
  }
  function stateClass(card: GithubResult) {
    return card.state === "merged"
      ? "text-brand-purple-text"
      : card.state === "open"
        ? "text-success"
        : "text-muted-foreground";
  }
  function place(card: GithubResult) {
    return card.number
      ? `${card.owner}/${card.repo} #${card.number}`
      : card.sha
        ? `${card.owner}/${card.repo} @${card.sha.slice(0, 7)}`
        : `${card.owner}/${card.repo}`;
  }
</script>

{#await load(href) then card}
  {#if card}<article
      data-github-card={card.href}
      class="mt-2 w-full max-w-md min-w-0 space-y-2 rounded-2xl bg-secondary-hover p-3"
    >
      <header class="flex min-w-0 items-center gap-2">
        {#if card.avatar}<img
            src={card.avatar}
            alt=""
            width="32"
            height="32"
            loading="lazy"
            referrerpolicy="no-referrer"
            class="size-8 shrink-0 rounded-full"
          />{:else}<span
            class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
            ><Icon icon="git-branch-01" size={16} /></span
          >{/if}
        <span class="min-w-0 flex-1 leading-tight"
          ><b class="block truncate text-sm"
            >{card.author ? `@${card.author}` : place(card)}</b
          ><span class="block truncate text-xs text-muted-foreground"
            >{place(card)}</span
          ></span
        >
        <IconButton
          label={vb.t("Abrir no GitHub")}
          href={card.href}
          target="_blank"
          rel="noopener noreferrer"
          class="text-muted-foreground hover:bg-input hover:text-foreground"
          ><Icon icon="link-external-01" size={16} /></IconButton
        >
      </header>
      <p class="m-0 text-xs text-muted-foreground">
        {kindLabel(card)}{#if stateLabel(card)}
          · <span class={stateClass(card)}>{stateLabel(card)}</span>{/if}
      </p>
      {#if card.kind !== "repo"}<p class="m-0 text-sm font-medium break-words">
          {card.title}
        </p>{/if}
      {#if card.description}<p
          class="m-0 text-sm break-words text-muted-foreground"
        >
          {card.description}
        </p>{/if}
      <p
        class="m-0 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"
      >
        {#if card.additions !== undefined}<span
            data-github-additions
            class="font-medium text-success">+{n(card.additions)}</span
          >{/if}
        {#if card.deletions !== undefined}<span
            data-github-deletions
            class="font-medium text-destructive-text">−{n(card.deletions)}</span
          >{/if}
        {#if card.changedFiles !== undefined}<span
            >{card.changedFiles === 1
              ? vb.t("1 arquivo")
              : vb.t("{n} arquivos", { n: n(card.changedFiles) })}</span
          >{/if}
        {#if card.commits !== undefined}<span
            >{card.commits === 1
              ? vb.t("1 commit")
              : vb.t("{n} commits", { n: n(card.commits) })}</span
          >{/if}
        {#if card.comments}<span
            >{card.comments === 1
              ? vb.t("1 comentário")
              : vb.t("{n} comentários", { n: n(card.comments) })}</span
          >{/if}
        {#if card.stars !== undefined}<span
            >{card.stars === 1
              ? vb.t("1 estrela")
              : vb.t("{n} estrelas", { n: n(card.stars) })}</span
          >{/if}
        {#if card.language}<span>{card.language}</span>{/if}
        {#if card.head && card.base}<span
            >{vb.t("de {head} para {base}", {
              head: card.head,
              base: card.base,
            })}</span
          >{/if}
      </p>
    </article>{/if}
{/await}
