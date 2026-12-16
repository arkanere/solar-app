<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { PUBLIC_CLOUDINARY_CLOUD_NAME } from '$env/static/public';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import * as Select from '$lib/components/ui/select';

	export type EditableProject = {
		id: number;
		title: string;
		pincode?: string;
		district?: string;
		city?: string;
		project_date?: string;
		cloudinary_public_id?: string;
	};

	export type PostRecentProjectProps = {
		show?: boolean;
		businessSlug?: string;
		/** When set, the dialog edits this project instead of creating a new one. */
		project?: EditableProject | null;
		onClose?: () => void;
		onPosted?: (project?: unknown) => void;
	};

	let {
		show = $bindable(false),
		businessSlug = '',
		project = null,
		onClose = () => {},
		onPosted = () => {}
	}: PostRecentProjectProps = $props();

	let isEditing = $derived(project !== null);

	// In edit mode the existing photo is kept unless a new one is picked, so the
	// image is only mandatory when creating.
	let existingImageUrl = $derived(
		project?.cloudinary_public_id
			? `https://res.cloudinary.com/${PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload/c_limit,w_400,q_auto,f_auto/${project.cloudinary_public_id}`
			: null
	);

	// Form data
	let formData = $state({
		projectTitle: '',
		pincode: '',
		district: '',
		city: '',
		projectDate: '',
		projectImage: null as File | null
	});

	// Image preview
	let imagePreview: string | null = $state(null);

	// Submission state
	let isSubmitting = $state(false);
	let errorMessage = $state('');
	let isDistrictLoading = $state(false);
	let cities = $state([]);
	let isCitiesLoading = $state(false);
	let lastFetchedPincode = $state('');
	let lastFetchedDistrict = $state('');
	// fetchCitiesByDistrict clears the selection whenever a district loads, which
	// would discard the city prefilled from the project being edited. Hold it here
	// and reapply once the list arrives. Null on the create path, so that is
	// unaffected.
	let pendingCity: string | null = $state(null);
	// getCities needs the state as well as the district, because district names
	// repeat across states. It is not a form field — it comes back from the
	// pincode lookup alongside the district.
	let projectState = $state('');

	// Suggested project names for consistency
	const suggestedNames = [
		'2kW Residential Solar Installation with ₹60,000 subsidy under PM Surya Ghar Yojana at [cityName]',
		'5kW Residential Solar Installation with ₹78,000 subsidy under PM Surya Ghar Yojana at [cityName]',
		'5kW Commercial Solar Installation at [cityName]',
		'5kW Agricultural Solar Installation at [cityName]'
	];

	// Function to use suggested name
	function useSuggestedName(name: string) {
		formData.projectTitle = name;
	}

	// Reset form data when modal is shown
	$effect(() => {
		if (show) {
			resetForm();
			isSubmitting = false;
			errorMessage = '';
		}
	});

	// Fetch district automatically when pincode changes
	$effect(() => {
		if (
			formData.pincode &&
			formData.pincode.length === 6 &&
			formData.pincode !== lastFetchedPincode
		) {
			fetchDistrictByPincode(formData.pincode);
		}
	});

	// Fetch cities when district changes
	$effect(() => {
		if (formData.district && projectState && formData.district !== lastFetchedDistrict) {
			fetchCitiesByDistrict(formData.district);
		}
	});

	function resetForm() {
		formData = {
			projectTitle: project?.title ?? '',
			pincode: project?.pincode ?? '',
			district: project?.district ?? '',
			city: project?.city ?? '',
			projectDate: project?.project_date ?? formatDate(new Date()),
			projectImage: null
		};
		imagePreview = null;
		cities = [];
		// Deliberately not seeded from the project: letting the pincode effect run
		// is what fetches the state, which the city lookup needs. It re-derives
		// the same district from the same pincode, and pendingCity below restores
		// the stored city once the list arrives.
		lastFetchedPincode = '';
		lastFetchedDistrict = '';
		pendingCity = project?.city ?? null;
		projectState = '';
		isDistrictLoading = false;
		isCitiesLoading = false;
	}

	// Format date as YYYY-MM-DD for the date input
	function formatDate(date: Date) {
		return date.toISOString().split('T')[0];
	}

	const close = () => {
		if (isSubmitting) return; // Prevent closing during submission
		show = false;
		onClose();
	};

	function handleOpenChange(open: boolean) {
		if (!open && !isSubmitting) {
			show = false;
			onClose();
		}
	}

	// Allowed image formats
	const allowedImageTypes = [
		'image/jpeg',
		'image/jpg',
		'image/png',
		'image/webp',
		'image/gif',
		'image/bmp',
		'image/tiff',
		'image/svg+xml'
	];

	// Absolute ceiling. Anything under this is downscaled rather than rejected —
	// phone camera apps (GPS Map Camera in particular) routinely write 10MB+
	// JPEGs, and the old hard 10MB reject silently cleared the file input.
	const maxImageSize = 25 * 1024 * 1024; // 25MB

	// Downscale above this, so the request body stays small. Cloudinary resizes
	// to 1200px wide anyway, so nothing is lost by doing it here first.
	const downscaleThreshold = 2 * 1024 * 1024; // 2MB
	const maxImageDimension = 1600;

	/**
	 * Shrink an oversized photo in the browser before upload. Returns the
	 * original file untouched if it is already small, or if the browser cannot
	 * decode it — the server is the backstop either way.
	 */
	async function downscaleImage(file: File): Promise<File> {
		if (file.size <= downscaleThreshold || file.type === 'image/svg+xml') return file;

		try {
			const bitmap = await createImageBitmap(file);
			const scale = Math.min(1, maxImageDimension / Math.max(bitmap.width, bitmap.height));

			const canvas = document.createElement('canvas');
			canvas.width = Math.round(bitmap.width * scale);
			canvas.height = Math.round(bitmap.height * scale);

			const ctx = canvas.getContext('2d');
			if (!ctx) return file;
			ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			bitmap.close();

			const blob = await new Promise<Blob | null>((resolve) =>
				canvas.toBlob(resolve, 'image/jpeg', 0.85)
			);
			if (!blob || blob.size >= file.size) return file;

			return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
				type: 'image/jpeg'
			});
		} catch (error) {
			console.error('Image downscale failed, uploading original:', error);
			return file;
		}
	}

	// Function to fetch district by pincode
	async function fetchDistrictByPincode(pincodeValue: string) {
		if (!pincodeValue || pincodeValue.length !== 6) {
			formData.district = '';
			lastFetchedPincode = '';
			return;
		}

		// Update last fetched pincode to prevent duplicate calls
		lastFetchedPincode = pincodeValue;
		isDistrictLoading = true;

		try {
			const res = await fetch('/api/getDistrictByPincode', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ pincode: pincodeValue })
			});
			const data = await res.json();

			if (data.success) {
				// Set before the district, so the effect that reacts to the district
				// and fetches cities already has a state to send.
				projectState = data.state ?? '';
				formData.district = data.district;
			} else {
				projectState = '';
				formData.district = ''; // Clear district if not found
				console.log('District not found for pincode:', pincodeValue);
			}
		} catch (error) {
			console.error('Error fetching district by pincode:', error);
			projectState = '';
			formData.district = ''; // Clear district on error
		} finally {
			isDistrictLoading = false;
		}
	}

	// Function to fetch cities by district
	async function fetchCitiesByDistrict(districtValue: string) {
		if (!districtValue) {
			cities = [];
			formData.city = '';
			lastFetchedDistrict = '';
			return;
		}

		// Update last fetched district to prevent duplicate calls
		lastFetchedDistrict = districtValue;
		isCitiesLoading = true;

		try {
			const res = await fetch('/api/getCities', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				// Country is left to the endpoint's 'in' default: projects are
				// India-only (main-app gates them on features.projects) and the
				// pincode field validates a 6-digit Indian PIN.
				body: JSON.stringify({ district: districtValue, state: projectState })
			});
			const data = await res.json();

			if (data.cities && data.cities.length > 0) {
				cities = data.cities;
				// Reset city selection when district changes
				formData.city = pendingCity && data.cities.includes(pendingCity) ? pendingCity : '';
				pendingCity = null;
			} else {
				console.log('Cities not found for district:', districtValue);
				cities = [];
				formData.city = '';
			}
		} catch (error) {
			console.error('Error fetching cities by district:', error);
			cities = [];
			formData.city = '';
		} finally {
			isCitiesLoading = false;
		}
	}

	// Handle image file selection
	async function handleImageChange(event: Event) {
		const target = event.target as HTMLInputElement;
		const picked = target.files?.[0];
		if (picked) {
			// Copy the photo into memory now. On Android the picked File is a live
			// handle to the gallery entry; if the gallery/camera app touches it
			// before submit, Chrome aborts the upload (ERR_UPLOAD_FILE_CHANGED) and
			// fetch throws a bare "Failed to fetch".
			let file: File;
			try {
				file = new File([await picked.arrayBuffer()], picked.name, { type: picked.type });
			} catch (error) {
				console.error('Could not read selected image:', error);
				toast.error('Could not read this photo. Please pick it again.');
				target.value = '';
				return;
			}

			// Validate file type
			if (!allowedImageTypes.includes(file.type)) {
				toast.error('Please upload a valid image file (JPG, PNG, WebP, GIF, BMP, TIFF, SVG)');
				target.value = ''; // Clear the input
				return;
			}

			if (file.size > maxImageSize) {
				toast.error('Image file size must be less than 25MB');
				target.value = ''; // Clear the input
				return;
			}

			// Downscale now too, so the in-memory copy stays small.
			formData.projectImage = await downscaleImage(file);

			// Create image preview
			const reader = new FileReader();
			reader.onload = (e: ProgressEvent<FileReader>) => {
				imagePreview = e.target?.result as string;
			};
			reader.readAsDataURL(file);
		}
	}

	const saveProject = async () => {
		if (isSubmitting) return; // Prevent multiple submissions

		try {
			isSubmitting = true;
			errorMessage = '';

			// Validate required fields
			if (!formData.projectTitle.trim()) {
				errorMessage = 'Project title is required';
				isSubmitting = false;
				return;
			}

			if (!formData.pincode.trim()) {
				errorMessage = 'Pincode is required';
				isSubmitting = false;
				return;
			}

			if (!formData.district.trim()) {
				errorMessage = 'District is required';
				isSubmitting = false;
				return;
			}

			// Required when posting, optional when editing: city is NULL on every
			// project created before it was persisted, so demanding one here would
			// block edits on all of them. It is saved when picked.
			if (!isEditing && !formData.city.trim()) {
				errorMessage = 'City is required';
				isSubmitting = false;
				return;
			}

			if (!formData.projectDate) {
				errorMessage = 'Project date is required';
				isSubmitting = false;
				return;
			}

			// A project without a photo is not useful on the public listing, and
			// until now nothing stopped one being posted. When editing, the existing
			// photo is kept unless a new one is picked, so a file is only required
			// if the project somehow has none.
			if (!formData.projectImage && !existingImageUrl) {
				errorMessage = 'Project image is required';
				isSubmitting = false;
				return;
			}

			if (formData.projectImage) {
				if (!allowedImageTypes.includes(formData.projectImage.type)) {
					errorMessage = 'Please upload a valid image file (JPG, PNG, WebP, GIF, BMP, TIFF, SVG)';
					isSubmitting = false;
					return;
				}

				if (formData.projectImage.size > maxImageSize) {
					errorMessage = 'Image file size must be less than 25MB';
					isSubmitting = false;
					return;
				}
			}

			// Create FormData object for file upload
			const formDataToSend = new FormData();
			formDataToSend.append('projectTitle', formData.projectTitle);
			formDataToSend.append('pincode', formData.pincode);
			formDataToSend.append('district', formData.district);
			formDataToSend.append('city', formData.city);
			formDataToSend.append('projectDate', formData.projectDate);
			formDataToSend.append('business_slug', businessSlug);

			if (formData.projectImage) {
				formDataToSend.append('projectImage', formData.projectImage);
			}

			if (isEditing && project) {
				formDataToSend.append('projectId', String(project.id));
			}

			console.log(isEditing ? 'Submitting project update' : 'Submitting project data with image');

			const response = await fetch(
				isEditing ? `/api/updateRecentProject` : `/api/postRecentProject`,
				{
					method: isEditing ? 'PUT' : 'POST',
					body: formDataToSend // Using FormData instead of JSON.stringify
				}
			);

			console.log('Response status:', response.status);
			const result = await response.json();
			console.log('Response data:', result);

			if (result.success) {
				onPosted(result.project);
				// Use a timeout to prevent race conditions
				setTimeout(() => {
					toast.success(isEditing ? 'Project updated successfully!' : 'Project posted successfully!');
					isSubmitting = false;
					show = false; // Close the modal after toast
					// Redirect to the recent projects page after a short delay
					setTimeout(() => {
						window.location.href = `/${businessSlug}/recent-projects`;
					}, 1500);
				}, 100);
			} else {
				errorMessage = result.error || (isEditing ? 'Failed to update project' : 'Failed to post project');
				toast.error(errorMessage);
				isSubmitting = false;
			}
		} catch (error) {
			console.error(isEditing ? 'Error updating project:' : 'Error posting project:', error);
			// fetch throws a TypeError ("Failed to fetch") when the request never
			// gets a response — network drop or an unreadable file.
			errorMessage =
				error instanceof TypeError
					? 'Upload failed. Check your internet connection, pick the photo again, and retry.'
					: error instanceof Error
						? error.message
						: `An error occurred while ${isEditing ? 'updating' : 'posting'} the project`;
			toast.error(errorMessage);
			isSubmitting = false;
		}
	};
</script>

<Dialog.Root open={show} onOpenChange={handleOpenChange}>
	<Dialog.Content class="max-w-[500px] max-h-[90vh] overflow-y-auto overflow-x-hidden">
		<Dialog.Header>
			<Dialog.Title>{isEditing ? 'Edit Project' : 'Post Recent Project'}</Dialog.Title>
		</Dialog.Header>

		<form
			class="flex flex-col gap-4 w-full"
			onsubmit={(e) => {
				e.preventDefault();
				saveProject();
			}}
		>
			{#if errorMessage}
				<div
					class="bg-destructive-muted text-destructive p-3 rounded border-l-4 border-destructive text-sm"
				>
					{errorMessage}
				</div>
			{/if}

			<div class="flex flex-col gap-2">
				<Label for="projectTitle">Project Title:</Label>
				<Textarea
					id="projectTitle"
					bind:value={formData.projectTitle}
					disabled={isSubmitting}
					rows={3}
					placeholder="Enter a project title..."
				/>
			</div>

			{#if !isEditing}
			<div class="p-4 bg-secondary rounded-lg border">
				<p class="font-medium text-sm text-muted-foreground mb-3">
					Suggested project titles:
				</p>
				<div class="flex flex-col gap-2 max-h-[200px] overflow-y-auto">
					{#each suggestedNames as suggestion}
						<Button
							type="button"
							variant="outline"
							size="sm"
							class="justify-start text-left h-auto py-2 px-3 whitespace-normal break-words"
							onclick={() => useSuggestedName(suggestion)}
							disabled={isSubmitting}
						>
							{suggestion}
						</Button>
					{/each}
				</div>
			</div>
			{/if}

			<div class="flex flex-col gap-2">
				<Label for="pincode">Pincode:</Label>
				<Input
					id="pincode"
					bind:value={formData.pincode}
					inputmode="numeric"
					maxlength={6}
					disabled={isSubmitting}
					placeholder="Enter 6-digit pincode"
				/>
			</div>

			<div class="flex flex-col gap-2">
				<Label for="district">District (Auto-filled):</Label>
				<Input
					id="district"
					bind:value={formData.district}
					readonly
					placeholder="District will be auto-filled based on pincode"
					class="bg-secondary text-muted-foreground cursor-not-allowed"
					disabled={isSubmitting}
				/>
				{#if isDistrictLoading}
					<small class="text-muted-foreground italic text-xs">Loading district...</small>
				{:else if formData.pincode && formData.pincode.length === 6 && !formData.district}
					<small class="text-destructive italic text-xs">District not found for this pincode</small>
				{/if}
			</div>

			<div class="flex flex-col gap-2">
				<Label for="city">{isEditing ? 'City (optional):' : 'City:'}</Label>
				<Select.Root type="single" bind:value={formData.city} disabled={isSubmitting || !formData.district || isCitiesLoading}>
					<Select.Trigger id="city" class="w-full">
						{formData.city || 'Select a city'}
					</Select.Trigger>
					<Select.Content>
						{#each cities as city}
							<Select.Item value={city}>{city}</Select.Item>
						{/each}
					</Select.Content>
				</Select.Root>
				{#if isCitiesLoading}
					<small class="text-muted-foreground italic text-xs">Loading cities...</small>
				{/if}
				{#if formData.district && !isCitiesLoading && cities.length === 0}
					<small class="text-destructive italic text-xs">No cities found for this district</small>
				{/if}
			</div>

			<div class="flex flex-col gap-2">
				<Label for="projectDate">Project Date:</Label>
				<Input
					id="projectDate"
					type="date"
					bind:value={formData.projectDate}
					disabled={isSubmitting}
				/>
			</div>

			<div class="flex flex-col gap-2">
				<Label for="projectImage">{isEditing ? 'Project Image (optional):' : 'Project Image:'}</Label>
				<Input
					id="projectImage"
					type="file"
					accept=".jpg,.jpeg,.png,.webp,.gif,.bmp,.tiff,.svg"
					onchange={handleImageChange}
					disabled={isSubmitting}
				/>
				<small class="text-muted-foreground italic text-xs">
					{isEditing
						? 'Leave empty to keep the current photo. Accepted formats: JPG, PNG, WebP, GIF, BMP, TIFF, SVG (Max: 25MB)'
						: 'Accepted formats: JPG, PNG, WebP, GIF, BMP, TIFF, SVG (Max: 25MB)'}
				</small>
				{#if !imagePreview && existingImageUrl}
					<div class="mt-2 border border-dashed p-2 rounded">
						<p class="text-xs text-muted-foreground mb-2">Current photo:</p>
						<img
							src={existingImageUrl}
							alt="Current project"
							loading="lazy"
							class="max-w-full max-h-[200px] object-contain"
						/>
					</div>
				{/if}
				{#if imagePreview}
					<div class="mt-2 border border-dashed p-2 rounded">
						<img
							src={imagePreview}
							alt="Project preview"
							loading="lazy"
							class="max-w-full max-h-[200px] object-contain"
						/>
					</div>
				{/if}
			</div>

			<Dialog.Footer class="mt-4 max-sm:flex-col">
				<Button variant="secondary" disabled={isSubmitting} onclick={close} class="max-sm:w-full">
					Cancel
				</Button>
				<Button
					type="submit"
					disabled={isSubmitting}
					class="bg-success text-success-foreground hover:bg-success/90 max-sm:w-full"
				>
					{#if isEditing}
						{isSubmitting ? 'Saving...' : 'Save Changes'}
					{:else}
						{isSubmitting ? 'Posting...' : 'Post Project'}
					{/if}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
