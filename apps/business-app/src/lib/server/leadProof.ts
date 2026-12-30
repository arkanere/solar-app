import { googleMapsLink } from '@solar/validation';

// What we checked on a lead that passed the lead tests, as text an installer
// reads. It runs on the server and gives only text, because this goes to the
// browser before a claim: never send the location or the bill itself.
//
// The share email has the same lines: solar-app-internal,
// admin-app-nextjs/src/shared/leads.ts, leadProof().

export interface LeadProofInput {
	passedTests: boolean | null;
	emailConfirmedAt: string | null;
	propertyType: string | null;
	ownership: string | null;
	installWhen: string | null;
	latitude: number | null;
	longitude: number | null;
	siteAddress: string | null;
	/** For a pump, the photo of the water source. */
	billCloudinaryPublicId: string | null;
}

const OWNERSHIP: Record<string, string> = {
	owner: 'Owner of the property',
	committee: 'Member of the society committee'
};
const INSTALL_WHEN: Record<string, string> = {
	within_1_month: 'wants to install within 1 month',
	'1_to_3_months': 'wants to install in 1–3 months'
};

/**
 * Empty when the lead did not pass. Each line has its own check, because the
 * bill and the map location were not always required to pass.
 */
export function leadProof(lead: LeadProofInput | null): string[] {
	if (lead?.passedTests !== true) return [];

	const isPump = lead.propertyType === 'pump';
	const hasPoint = lead.latitude !== null && lead.longitude !== null;
	const owner = isPump && lead.ownership === 'owner' ? 'Owner of the land' : OWNERSHIP[lead.ownership ?? ''];
	const intent = [owner, INSTALL_WHEN[lead.installWhen ?? '']].filter(Boolean).join(', ');

	const lines: string[] = [];
	if (lead.emailConfirmedAt) lines.push('Request confirmed by email');
	if (lead.billCloudinaryPublicId) {
		lines.push(isPump ? 'Photo of the water source uploaded' : 'Electricity bill uploaded');
	}
	if (hasPoint || googleMapsLink(lead.siteAddress)) {
		lines.push('Map location given to Solar Vipani');
	}
	if (intent) lines.push(intent[0].toUpperCase() + intent.slice(1));
	return lines;
}
