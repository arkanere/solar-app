<script lang="ts">
	import { BadgeCheck, Check } from '@lucide/svelte';

	// `proof` comes from leadProof() on the server. It is empty for a lead that
	// did not pass the lead tests, and then nothing shows.
	let { proof = [], hint = null }: { proof?: string[]; hint?: string | null } = $props();
</script>

{#if proof.length > 0}
	<div class="rounded-md bg-success-muted px-3 py-2 text-sm text-foreground">
		<p class="flex items-center gap-1.5 font-semibold">
			<BadgeCheck size={16} class="shrink-0 text-success" aria-hidden="true" />
			Verified Lead
		</p>
		<ul class="mt-1.5 list-none space-y-1 p-0">
			{#each proof as line (line)}
				<li class="flex items-start gap-1.5">
					<Check size={16} class="mt-0.5 shrink-0 text-success" aria-hidden="true" />
					<span>{line}</span>
				</li>
			{/each}
		</ul>
		{#if hint}
			<p class="mt-1.5 text-muted-foreground">{hint}</p>
		{/if}
	</div>
{/if}
