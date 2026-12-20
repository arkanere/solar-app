/**
 * Shared Lead Constants
 * Single source of truth for lead-related constants, types, and utilities
 */

// ===== TYPES =====

export type LeadCategory = 1 | 2;
export type LeadStage = 0 | 1 | 2 | 3;
export type LeadStatus = boolean;

// ===== CATEGORY CONSTANTS =====

export const LEAD_CATEGORIES = {
	1: 'Non-Exclusive',
	2: 'Non-Exclusive-Claimed'
} as const;

export const LEAD_CATEGORIES_WITH_ALL = {
	all: 'All Categories',
	1: 'Non-Exclusive-Available',
	2: 'Non-Exclusive-Claimed'
} as const;

// ===== STAGE CONSTANTS =====

/** Stages for Non-Exclusive available leads (category 1) */
export const AVAILABLE_STAGES = [
	'New Inquiry',
	'Contacted',
	'Proposal Sent',
	'Won'
] as const;

/** Stages for Non-Exclusive-Claimed leads (category 2) */
export const NON_EXCLUSIVE_CLAIMED_STAGES = [
	'Claimed',
	'Contacted',
	'Proposal Sent',
	'Won'
] as const;

/** Display stages for Non-Exclusive-Claimed leads (includes pre-claim qualification stage) */
export const NON_EXCLUSIVE_CLAIMED_DISPLAY_STAGES = [
	'Qualified by Solar Vipani',
	'Claimed',
	'Contacted',
	'Proposal Sent',
	'Won'
] as const;

/** Stage mapping with numeric keys for filters */
export const STAGES_MAP = {
	all: 'All Stages',
	0: 'New Inquiry',
	1: 'Contacted',
	2: 'Proposal Sent',
	3: 'Won'
} as const;

/** Non-Exclusive-Claimed stage mapping with numeric keys for filters */
export const NON_EXCLUSIVE_CLAIMED_STAGES_MAP = {
	all: 'All Stages',
	0: 'Claimed',
	1: 'Contacted',
	2: 'Proposal Sent',
	3: 'Won'
} as const;

// ===== UTILITY FUNCTIONS =====

/**
 * Get the appropriate stages array based on lead category
 */
export function getStagesForCategory(category: LeadCategory): readonly string[] {
	return category === 2 ? NON_EXCLUSIVE_CLAIMED_STAGES : AVAILABLE_STAGES;
}

/**
 * Get the display stages array based on lead category (includes extra display stage for claimed leads)
 */
export function getDisplayStagesForCategory(category: LeadCategory): readonly string[] {
	return category === 2 ? NON_EXCLUSIVE_CLAIMED_DISPLAY_STAGES : AVAILABLE_STAGES;
}

/**
 * Get the stages map based on lead category (for filters)
 */
export function getStagesMapForCategory(
	category: LeadCategory | 'all' | string
): typeof STAGES_MAP | typeof NON_EXCLUSIVE_CLAIMED_STAGES_MAP {
	return category === 2 || category === '2' ? NON_EXCLUSIVE_CLAIMED_STAGES_MAP : STAGES_MAP;
}

/**
 * Get category label from category number
 */
export function getCategoryLabel(category: LeadCategory): string {
	return LEAD_CATEGORIES[category];
}

/**
 * Get stage label from stage number and category
 */
export function getStageLabel(stage: LeadStage, category: LeadCategory): string {
	const stages = getStagesForCategory(category);
	return stages[stage] ?? stages[0];
}
