<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { ShieldAlert, Check, X } from '@lucide/svelte';
	import { cn } from '$lib/utils';

	type ClaimGateStatus = {
		totalClaimedLeads: number;
		staleLeadsCount: number;
		staleLeadsPercent: number;
		staleLeadsToUpdate: number;
		staleLeadId: number | null;
		projectsCount: number;
		recentProjectExists: boolean;
		profileComplete: boolean;
		missingContact: string[];
		contactPerson: { full_name: string; role: string; description: string | null } | null;
		gateApplies: boolean;
		isBlocked: boolean;
		reasons: string[];
	};

	type Props = {
		claimGate: ClaimGateStatus;
		businessSlug: string;
		onOpenEditProfile?: () => void;
		onOpenContactPerson?: () => void;
	};

	let {
		claimGate,
		businessSlug,
		onOpenEditProfile = () => {},
		onOpenContactPerson = () => {}
	}: Props = $props();

	let contactRequirement = $derived({
		label: 'Add phone and email',
		detail: claimGate.missingContact.length > 0
			? `Missing ${claimGate.missingContact.join(' and ')}`
			: 'Done',
		met: claimGate.missingContact.length === 0,
		action: 'openEditProfile',
		actionLabel: 'Edit Profile'
	});

	let contactPersonRequirement = $derived({
		label: 'Add contact person',
		detail: claimGate.contactPerson ? 'Done' : 'Who is responsible for this account',
		met: !!claimGate.contactPerson,
		action: 'openContactPerson',
		actionLabel: 'Add Details'
	});

	// The other requirements only apply from 3 claimed leads (CLAIM_GATE_MIN_CLAIMS); contact always does
	let gateRequirements = $derived([
		{
			label: 'Update your leads',
			detail: `${claimGate.staleLeadsCount} of ${claimGate.totalClaimedLeads} stuck at "Claimed" — update ${claimGate.staleLeadsToUpdate} more`,
			met: claimGate.staleLeadsToUpdate === 0,
			// Opens one stuck lead, scrolled to its stage section, with the button highlighted
			action: claimGate.staleLeadId != null
				? `/${businessSlug}/crm/leads/${claimGate.staleLeadId}?guide=stage#stage`
				: `/${businessSlug}/crm`,
			actionLabel: claimGate.staleLeadId != null ? 'Update lead' : 'Open CRM'
		},
		{
			label: 'Post 6+ projects',
			detail: `${claimGate.projectsCount}/6 posted`,
			met: claimGate.projectsCount >= 6,
			action: `/${businessSlug}/recent-projects`,
			actionLabel: 'Add Project'
		},
		{
			label: 'Recent project (last 60 days)',
			detail: claimGate.recentProjectExists ? 'Done' : 'No recent project',
			met: claimGate.recentProjectExists,
			action: `/${businessSlug}/recent-projects`,
			actionLabel: 'Add Project'
		},
		{
			label: 'Complete business profile',
			detail: claimGate.profileComplete ? 'Done' : 'Missing fields',
			met: claimGate.profileComplete,
			action: 'openEditProfile',
			actionLabel: 'Edit Profile'
		}
	]);

	// Only what still blocks claiming is shown
	let requirements = $derived(
		[contactRequirement, contactPersonRequirement, ...(claimGate.gateApplies ? gateRequirements : [])]
			.filter((req) => !req.met)
	);

	function handleAction(action: string) {
		if (action === 'openEditProfile') {
			onOpenEditProfile();
		} else if (action === 'openContactPerson') {
			onOpenContactPerson();
		} else {
			window.location.href = action;
		}
	}
</script>

{#if claimGate.isBlocked}
	<!-- A paused "Claim Now" button links to #claim-gate; the ring shows when it does -->
	<Card.Root
		id="claim-gate"
		class="mb-6 scroll-mt-4 border-destructive/40 bg-destructive/5 target:ring-2 target:ring-destructive"
	>
		<Card.Header class="pb-3">
			<div class="flex items-center gap-3">
				<ShieldAlert class="text-destructive shrink-0" size={24} />
				<div>
					<Card.Title class="text-lg font-bold text-destructive">Claiming Paused</Card.Title>
					<Card.Description class="mt-1">
						Complete these requirements to claim new leads
					</Card.Description>
				</div>
			</div>
		</Card.Header>
		<Card.Content class="pt-0">
			<ul class="list-none p-0 m-0 space-y-3">
				{#each requirements as req}
					<li class={cn(
						'flex items-center justify-between gap-3 p-3 rounded-lg',
						req.met ? 'bg-success/10' : 'bg-destructive/5 border border-destructive/20'
					)}>
						<div class="flex items-center gap-3 flex-1 min-w-0">
							{#if req.met}
								<Check size={18} class="text-success shrink-0" />
							{:else}
								<X size={18} class="text-destructive shrink-0" />
							{/if}
							<div class="min-w-0">
								<p class="text-sm font-semibold text-foreground m-0">{req.label}</p>
								<p class="text-xs text-muted-foreground m-0">{req.detail}</p>
							</div>
						</div>
						{#if !req.met}
							<Button size="sm" variant="outline" class="shrink-0" onclick={() => handleAction(req.action)}>
								{req.actionLabel}
							</Button>
						{/if}
					</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
{/if}
