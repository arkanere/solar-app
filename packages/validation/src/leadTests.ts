// The 4 tests a lead must pass before admin lists it, and the answers they read.
//
// The server decides, never the browser. A lead that fails is saved, not listed.

import { inMobile } from './primitives';

/** `flat`: a flat owner's own system. `society`: one for the whole society. */
export const PROPERTY_TYPES = ['home', 'flat', 'society', 'business', 'pump'] as const;
export const OWNERSHIPS = ['owner', 'committee', 'neither'] as const;
export const PUMP_HPS = ['1', '2', '3', '5', '7.5', '10', 'not_sure'] as const;
export const WATER_SOURCES = ['borewell', 'open_well', 'canal_or_river', 'pond', 'other'] as const;
/** How a pump customer will pay. It never fails a lead: it tells us which installers fit. */
export const PUMP_PAYMENTS = ['full_cost', 'subsidy_applied', 'subsidy_not_applied'] as const;
export const INSTALL_TIMES = ['within_1_month', '1_to_3_months', 'later', 'not_sure'] as const;

const MAPS_LINK =
	/https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(?:www\.)?google\.(?:com|co\.in)\/maps[/?@]|maps\.google\.(?:com|co\.in)\/)[^\s<>"']+/i;

/** The Google Maps link in a text, or null. The app's Share button adds the place name. */
export function googleMapsLink(text: string | null): string | null {
	return text ? (MAPS_LINK.exec(text)?.[0] ?? null) : null;
}

/** Rupees a month. */
export const MIN_MONTHLY_BILL = 1000;

/** Named like the leaddata columns in @solar/db, so a row can be passed as it is. */
export interface LeadTestInput {
	phone: string;
	emailConfirmedAt: string | null;
	propertyType: string | null;
	ownership: string | null;
	hasRoofPermission: boolean | null;
	monthlyBill: number | null;
	pumpHp: string | null;
	waterSource: string | null;
	borewellDepthFt: number | null;
	installWhen: string | null;
	latitude: number | null;
	longitude: number | null;
	/** A Google Maps link. Leads from before 2026-12-20 can have a typed address, which fails. */
	siteAddress: string | null;
	/** The electricity bill. For a pump, the photo of the water source. */
	billCloudinaryPublicId: string | null;
}

/** Each one completes "We have not sent it to installers, because ...". */
export const LEAD_TEST_REASONS = {
	phone: 'the phone number is not a valid Indian mobile number',
	email: 'you have not confirmed your request from our email',
	owner: 'only the owner of the property or land can request quotes',
	committee: 'only a flat owner or a member of the society committee can request quotes',
	roof: 'you need permission to use the roof',
	location: 'we do not have the map location of the property',
	bill_photo: 'we do not have your electricity bill',
	water_photo: 'we do not have a photo of the water source',
	bill: `solar is usually not worth the cost for a bill below ₹${MIN_MONTHLY_BILL.toLocaleString('en-IN')} a month`,
	water: 'we need the water source or the borewell depth',
	pump: 'we need the pump HP, or "not sure"',
	time: 'you do not plan to install within 3 months'
} as const;

export type LeadTestFailure = keyof typeof LEAD_TEST_REASONS;

export function passesLeadTests(lead: LeadTestInput): {
	passed: boolean;
	failures: LeadTestFailure[];
} {
	const failures: LeadTestFailure[] = [];

	// 1. Real person
	if (!inMobile.safeParse(lead.phone).success) failures.push('phone');
	if (!lead.emailConfirmedAt) failures.push('email');

	// 2. Can install. The roof of a society is shared, so a flat owner needs permission.
	if (lead.propertyType === 'society') {
		if (lead.ownership !== 'committee') failures.push('committee');
	} else if (lead.ownership !== 'owner') {
		failures.push('owner');
	}
	if (lead.propertyType === 'flat' && !lead.hasRoofPermission) failures.push('roof');
	const hasPoint = lead.latitude !== null && lead.longitude !== null;
	if (!hasPoint && !googleMapsLink(lead.siteAddress)) failures.push('location');

	// 3. Worth installing
	if (lead.propertyType === 'pump') {
		if (!lead.waterSource && lead.borewellDepthFt === null) failures.push('water');
		if (!lead.pumpHp) failures.push('pump');
		if (!lead.billCloudinaryPublicId) failures.push('water_photo');
	} else {
		if ((lead.monthlyBill ?? 0) < MIN_MONTHLY_BILL) failures.push('bill');
		if (!lead.billCloudinaryPublicId) failures.push('bill_photo');
	}

	// 4. Wants it now
	if (lead.installWhen !== 'within_1_month' && lead.installWhen !== '1_to_3_months') {
		failures.push('time');
	}

	return { passed: failures.length === 0, failures };
}
