/* eslint-disable-next-line no-restricted-syntax -- Interactive leaf. One question per screen: the current screen and every answer are local state reacting to clicks and typing. */
'use client';

/**
 * The India project form: one question per screen, then an estimate, the bill and
 * the location. The contact details come last, so nobody gives a phone number and
 * then finds out that we need more. US keeps `LeadForm`.
 *
 * It saves once, at the end. The electricity bill (for a pump, a photo of the
 * water source) and the map location are required, and nothing is stored without
 * them.
 *
 * The checks here only stop a wrong entry early. The server validates again and
 * decides whether the lead passes. A customer whose answers already fail is told
 * on the estimate screen, before we ask for contact details.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import {
  googleMapsLink,
  LEAD_TEST_REASONS,
  passesLeadTests,
  type LeadTestFailure
} from '@solar/validation';
import { RangeField } from '@/components/tools/Field';
import { BreakdownRow } from '@/components/tools/Panel';
import { capture } from '@/lib/analytics';
import { BILL_TYPES, MAX_BILL_BYTES, PHOTO_TYPES } from '@/lib/bill';
import { PUMP_PRICING } from '@/lib/directory/pricing';
import {
  centralSubsidy,
  costRange,
  monthlySaving,
  rupees,
  rupeesRange,
  systemSizeFromBill
} from '@/lib/tools/estimate';

/** The calculator's default tariff, Rs per unit. */
const RATE_PER_UNIT = 8;

/** Metres. A computer often knows only the city, and that is no use to us. */
const MAX_LOCATION_ERROR = 500;

/** The lead tests that the questions before the estimate already decide. */
const ANSWER_TESTS: LeadTestFailure[] = ['owner', 'committee', 'roof', 'bill', 'time'];

type Step =
  | 'type'
  | 'pincode'
  | 'society_role'
  | 'roof'
  | 'owner'
  | 'bill'
  | 'water'
  | 'hp'
  | 'grid'
  | 'when'
  | 'estimate'
  | 'payment'
  | 'bill_photo'
  | 'water_photo'
  | 'location'
  | 'contact'
  | 'check_phone'
  | 'done';

type Answers = {
  /** What was picked on the first screen. `flat` is a society answer, see `propertyType`. */
  type?: 'home' | 'society' | 'business' | 'pump';
  ownership?: 'owner' | 'committee' | 'neither';
  hasRoofPermission?: boolean;
  pincode: string;
  bill: string;
  systemKw: number;
  waterSource?: string;
  borewellDepth: string;
  pumpHp?: string;
  farmHasGrid?: boolean;
  pumpPayment?: string;
  installWhen?: string;
  name: string;
  phone: string;
  email: string;
  consent: boolean;
  latitude?: number;
  longitude?: number;
  mapsLink: string;
  /** For a pump, the photo of the water source. */
  billFile?: File;
};

const EMPTY: Answers = {
  pincode: '',
  bill: '',
  systemKw: 1,
  borewellDepth: '',
  name: '',
  phone: '',
  email: '',
  consent: false,
  mapsLink: ''
};

/** A flat owner buys their own system, so the server treats it as its own type. */
function propertyType(a: Answers) {
  return a.type === 'society' && a.ownership === 'owner' ? 'flat' : a.type;
}

function stepsFor(a: Answers): Step[] {
  const questions: Step[] =
    a.type === 'pump'
      ? ['owner', 'water', 'hp', 'grid']
      : a.type === 'society'
        ? ['society_role', ...(a.ownership === 'owner' ? (['roof'] as const) : []), 'bill']
        : ['owner', 'bill'];
  return [
    'type',
    'pincode',
    ...questions,
    'when',
    'estimate',
    ...(a.type === 'pump' ? (['payment', 'water_photo'] as const) : (['bill_photo'] as const)),
    'location',
    'contact',
    'check_phone',
    'done'
  ];
}

/** Why these answers cannot become a quote request. Same rules as the server. */
function answerProblems(a: Answers): string[] {
  return passesLeadTests({
    propertyType: propertyType(a) ?? null,
    ownership: a.ownership ?? null,
    hasRoofPermission: a.hasRoofPermission ?? null,
    monthlyBill: Number(digits(a.bill)),
    installWhen: a.installWhen ?? null,
    // Not asked yet, or not decided here. ANSWER_TESTS leaves their failures out.
    phone: '',
    emailConfirmedAt: null,
    pumpHp: null,
    waterSource: null,
    borewellDepthFt: null,
    latitude: null,
    longitude: null,
    siteAddress: null,
    billCloudinaryPublicId: null
  })
    .failures.filter((failure) => ANSWER_TESTS.includes(failure))
    .map((failure) => LEAD_TEST_REASONS[failure]);
}

/** The page of this site the visitor was on before this one, or this page. */
function leadSource(pathname: string): string {
  if (!document.referrer) return pathname;
  const from = new URL(document.referrer);
  return from.origin === window.location.origin ? from.pathname.slice(0, 255) : pathname;
}

const digits = (value: string) => value.replace(/\D/g, '');

/** Drops spaces and a leading +91, 91 or 0. */
function cleanPhone(value: string) {
  return digits(value).replace(/^(?:0|91)(?=\d{10}$)/, '');
}

/** The slider's range. Big bills need big systems, where 0.1 kW means nothing. */
function sizeRange(bill: number) {
  const suggested = systemSizeFromBill(bill, RATE_PER_UNIT);
  const max = Math.max(10, Math.ceil(suggested * 2));
  return max > 10
    ? { suggested: Math.round(suggested), max, step: 1 }
    : { suggested, max, step: 0.1 };
}

/**
 * Makes a photo small enough to send, and keeps it readable. Drawing it again
 * also drops the photo's hidden data. A PDF goes as it is.
 */
async function prepareBill(file: File): Promise<File> {
  if (file.type === 'application/pdf') return file;
  const photo = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(photo.width, photo.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  canvas.getContext('2d')!.drawImage(photo, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85)
  );
  if (!blob) throw new Error('The photo could not be read');
  return new File([blob], 'bill.jpg', { type: 'image/jpeg' });
}

const FIELD =
  'w-full rounded-md border border-line-strong bg-surface px-sm py-xs text-base transition-colors duration-fast ease-standard placeholder:text-ink-subtle disabled:opacity-60';
const CHOICE =
  'w-full cursor-pointer rounded-md border border-line-strong bg-surface px-md py-sm text-left text-base transition-colors duration-fast ease-standard hover:border-action hover:bg-accent-surface aria-pressed:border-action aria-pressed:bg-accent-surface';

export function ProjectForm({ place }: { place: string }) {
  const formId = useId();
  const pathname = usePathname();
  const [answers, setAnswers] = useState<Answers>(EMPTY);
  const [step, setStep] = useState<Step>('type');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ passed: boolean; reasons: string[] } | null>(null);

  // A new screen replaces the old one, so focus moves to its question.
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) firstRender.current = false;
    else heading.current?.focus();
  }, [step]);

  const steps = stepsFor(answers);
  const index = steps.indexOf(step);
  const isPump = answers.type === 'pump';
  const bill = Number(digits(answers.bill));
  const size = sizeRange(bill);
  const phone = cleanPhone(answers.phone);
  const problems = answerProblems(answers);

  function set(change: Partial<Answers>) {
    setAnswers((prev) => ({ ...prev, ...change }));
    setError('');
  }

  /** Saves the answer and shows the next screen. */
  function next(change: Partial<Answers> = {}) {
    const updated = { ...answers, ...change };
    const order = stepsFor(updated);
    setAnswers(updated);
    setError('');
    capture('project_step_done', {
      step,
      property_type: propertyType(updated),
      source_url: leadSource(pathname)
    });
    setStep(order[order.indexOf(step) + 1]!);
  }

  function back() {
    setError('');
    setStep(steps[index - 1]!);
  }

  function locate() {
    if (!navigator.geolocation) {
      setError('This browser cannot share a location. Please paste a Google Maps link.');
      return;
    }
    setBusy(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setBusy(false);
        if (coords.accuracy > MAX_LOCATION_ERROR) {
          setError('This device does not know its exact location. Please paste a Google Maps link.');
        } else {
          set({ latitude: coords.latitude, longitude: coords.longitude });
        }
      },
      () => {
        setBusy(false);
        setError('We could not get your location. Please paste a Google Maps link.');
      },
      { enableHighAccuracy: true, timeout: 15_000 }
    );
  }

  async function request() {
    const type = propertyType(answers);
    const body = new FormData();
    body.set(
      'answers',
      JSON.stringify({
        property_type: type,
        name: answers.name,
        phone,
        email: answers.email.trim(),
        postalCode: answers.pincode,
        ownership: answers.ownership,
        install_when: answers.installWhen,
        marketing_consent: answers.consent,
        latitude: answers.latitude,
        longitude: answers.longitude,
        maps_link: answers.latitude === undefined ? answers.mapsLink : null,
        urlParam: leadSource(pathname),
        ...(isPump
          ? {
              pump_hp: answers.pumpHp,
              water_source: answers.waterSource,
              borewell_depth_ft: Number(digits(answers.borewellDepth)) || null,
              farm_has_grid: answers.farmHasGrid,
              pump_payment: answers.pumpPayment
            }
          : {
              monthly_bill: bill,
              system_kw: answers.systemKw,
              ...(type === 'flat' ? { has_roof_permission: answers.hasRoofPermission } : {})
            })
      })
    );
    if (answers.billFile) body.set('bill', answers.billFile);

    setBusy(true);
    setError('');
    try {
      const response = await fetch('/in/api/requestQuotes', { method: 'POST', body });
      const data = await response.json().catch(() => null);
      if (response.ok && data?.success) {
        capture('quote_submitted', { source_url: leadSource(pathname), passed: data.passed });
        setResult({ passed: data.passed, reasons: data.reasons });
        next();
      } else {
        setError(data?.error ?? 'Something went wrong. Please try again.');
      }
    } catch {
      setError('We could not reach our server. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function chooseBill(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    set({ billFile: undefined });
    try {
      const billFile = await prepareBill(file);
      if (billFile.size > MAX_BILL_BYTES) setError('This file is too big. Choose one below 4 MB.');
      else set({ billFile });
    } catch {
      setError(`We cannot open this file. Choose a JPG or PNG photo${isPump ? '' : ', or a PDF'}.`);
    } finally {
      setBusy(false);
    }
  }

  /** `choose` goes to the next screen at once: there is nothing else to fill in. */
  function choices<T>(
    options: [value: T, label: string][],
    current: T | undefined,
    choose: (value: T) => void
  ) {
    return (
      <div className="flex flex-col gap-sm">
        {options.map(([value, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={current === value}
            onClick={() => choose(value)}
            className={CHOICE}
          >
            {label}
          </button>
        ))}
      </div>
    );
  }

  const YES_NO: [boolean, string][] = [
    [true, 'Yes'],
    [false, 'No']
  ];

  function text(
    field: 'pincode' | 'bill' | 'borewellDepth' | 'name' | 'phone' | 'email',
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement>
  ) {
    const id = `${formId}-${field}`;
    return (
      <div>
        <label htmlFor={id} className="block text-sm font-semibold">
          {label}
        </label>
        <input
          type="text"
          {...props}
          id={id}
          value={answers[field]}
          disabled={busy}
          onChange={(e) => set({ [field]: e.target.value })}
          className={`${FIELD} mt-2xs`}
        />
      </div>
    );
  }

  function file(label: string, types: string[], added: string) {
    const id = `${formId}-file`;
    return (
      <>
        <div>
          <label htmlFor={id} className="block text-sm font-semibold">
            {label}
          </label>
          <input
            id={id}
            type="file"
            accept={types.join(',')}
            disabled={busy}
            onChange={(e) => chooseBill(e.target.files?.[0])}
            className={`${FIELD} mt-2xs`}
          />
        </div>
        {answers.billFile ? (
          <p role="status" className="text-sm font-semibold text-success">
            {added}
          </p>
        ) : null}
      </>
    );
  }

  /** The typed screens. `check` returns what is wrong, or nothing. */
  function form(
    check: () => string | false,
    go: () => void,
    label: string,
    fields: React.ReactNode
  ) {
    return (
      <form
        noValidate
        className="flex flex-col gap-md"
        onSubmit={(event) => {
          event.preventDefault();
          const problem = check();
          if (problem) setError(problem);
          else go();
        }}
      >
        {fields}
        <button type="submit" disabled={busy} className="btn btn-primary">
          {busy ? 'Please wait…' : label}
        </button>
      </form>
    );
  }

  const screens: Record<Step, () => { title: string; body: React.ReactNode }> = {
    type: () => ({
      title: 'What is the solar system for?',
      body: (
        <>
          {choices<NonNullable<Answers['type']>>(
            [
              ['home', 'My home'],
              ['society', 'A housing society or flat'],
              ['business', 'A business'],
              ['pump', 'A solar water pump']
            ],
            answers.type,
            // A different type asks different questions, so its old answers go. So does
            // the file: a bill is not a photo of a borewell.
            (type) =>
              next(
                type === answers.type
                  ? {}
                  : {
                      type,
                      ownership: undefined,
                      hasRoofPermission: undefined,
                      billFile: undefined
                    }
              )
          )}
          <p className="mt-md text-sm">
            <Link href="/in/partners">I am an installer</Link>
          </p>
        </>
      )
    }),

    pincode: () => ({
      title: isPump ? 'What is the PIN code of the farm?' : 'What is the PIN code of the property?',
      body: form(
        () => !/^\d{6}$/.test(answers.pincode.trim()) && 'Enter a 6-digit PIN code',
        () => next({ pincode: answers.pincode.trim() }),
        'Continue',
        text('pincode', 'PIN code', {
          inputMode: 'numeric',
          autoComplete: 'postal-code',
          maxLength: 6
        })
      )
    }),

    society_role: () => ({
      title: 'What is your role in the society?',
      body: choices<NonNullable<Answers['ownership']>>(
        [
          ['committee', 'Committee member, for the whole society'],
          ['owner', 'Flat owner, for my own flat'],
          ['neither', 'Neither of these']
        ],
        answers.ownership,
        (ownership) => next({ ownership })
      )
    }),

    roof: () => ({
      title: 'Do you have permission to use the roof?',
      body: choices(YES_NO, answers.hasRoofPermission, (hasRoofPermission) =>
        next({ hasRoofPermission })
      )
    }),

    owner: () => ({
      title: isPump ? 'Do you own the land?' : 'Do you own the property?',
      body: choices<NonNullable<Answers['ownership']>>(
        [
          ['owner', 'Yes'],
          ['neither', 'No']
        ],
        answers.ownership,
        (ownership) => next({ ownership })
      )
    }),

    bill: () => ({
      title:
        answers.type === 'society' && answers.ownership !== 'owner'
          ? 'What is the society’s monthly electricity bill?'
          : 'What is your monthly electricity bill?',
      body: form(
        () => bill === 0 && 'Enter your monthly bill in rupees',
        () => next({ systemKw: size.suggested }),
        'Continue',
        text('bill', 'Monthly bill in rupees', {
          inputMode: 'numeric',
          placeholder: '2500',
          maxLength: 10
        })
      )
    }),

    water: () => ({
      title: 'Where does the water come from?',
      body: form(
        () => !answers.waterSource && 'Choose the water source',
        () => next(),
        'Continue',
        <>
          {choices(
            [
              ['borewell', 'Borewell'],
              ['open_well', 'Open well'],
              ['canal_or_river', 'Canal or river'],
              ['pond', 'Pond'],
              ['other', 'Other']
            ],
            answers.waterSource,
            (waterSource) => set({ waterSource, borewellDepth: '' })
          )}
          {answers.waterSource === 'borewell'
            ? text('borewellDepth', 'Borewell depth in feet, if you know it', {
                inputMode: 'numeric',
                maxLength: 4
              })
            : null}
        </>
      )
    }),

    hp: () => ({
      title: 'What pump size do you need?',
      body: choices(
        ['1', '2', '3', '5', '7.5', '10', 'not_sure'].map((hp): [string, string] => [
          hp,
          hp === 'not_sure' ? 'Not sure' : `${hp} HP`
        ]),
        answers.pumpHp,
        (pumpHp) => next({ pumpHp })
      )
    }),

    grid: () => ({
      title: 'Does the farm have an electricity connection?',
      body: choices(YES_NO, answers.farmHasGrid, (farmHasGrid) => next({ farmHasGrid }))
    }),

    when: () => ({
      title: 'When do you want to install?',
      body: choices(
        [
          ['within_1_month', 'Within 1 month'],
          ['1_to_3_months', 'In 1–3 months'],
          ['later', 'Later'],
          ['not_sure', 'Not sure']
        ],
        answers.installWhen,
        (installWhen) => next({ installWhen })
      )
    }),

    estimate: () => ({
      title: 'Your estimate',
      body: (
        <div className="flex flex-col gap-md">
          {isPump ? pumpEstimate() : rooftopEstimate()}
          {problems.length > 0 ? (
            <p className="rounded-md bg-surface-sunken p-md text-sm">
              You cannot request quotes now, because {problems.join(', and ')}. If an answer is
              wrong, press Back and change it.
            </p>
          ) : (
            <>
              <p className="text-sm text-ink-muted">
                {isPump
                  ? 'To get quotes, you also need a photo of the water source and the map location of the farm.'
                  : 'To get quotes, you also need a photo of your latest electricity bill and the map location of the property.'}
              </p>
              <button type="button" onClick={() => next()} className="btn btn-primary">
                Get quotes
              </button>
            </>
          )}
        </div>
      )
    }),

    bill_photo: () => ({
      title:
        answers.type === 'society' && answers.ownership !== 'owner'
          ? 'Add the society’s latest electricity bill'
          : 'Add your latest electricity bill',
      body: form(
        () => !answers.billFile && 'Add a photo or PDF of the bill',
        () => next(),
        'Continue',
        <>
          <p className="text-sm text-ink-muted">
            Take a clear photo of the full first page. Only our team and the installers who accept
            your request can see it.
          </p>
          {file('Photo or PDF of the bill', BILL_TYPES, 'Bill added.')}
        </>
      )
    }),

    payment: () => ({
      title: 'How will you pay for the pump?',
      body: choices(
        [
          ['full_cost', 'Full cost, without subsidy'],
          ['subsidy_applied', 'With subsidy, I have already applied'],
          ['subsidy_not_applied', 'With subsidy, I have not applied yet']
        ],
        answers.pumpPayment,
        (pumpPayment) => next({ pumpPayment })
      )
    }),

    water_photo: () => ({
      title: 'Add a photo of the water source',
      body: form(
        () => !answers.billFile && 'Add a photo of the water source',
        () => next(),
        'Continue',
        <>
          <p className="text-sm text-ink-muted">
            Take a clear photo of the borewell, well, canal or pond. Only our team and the
            installers who accept your request can see it.
          </p>
          {file('Photo of the water source', PHOTO_TYPES, 'Photo added.')}
        </>
      )
    }),

    location: () => ({
      title: isPump ? 'Where is the farm?' : 'Where is the property?',
      body: form(
        () =>
          answers.latitude === undefined &&
          !googleMapsLink(answers.mapsLink) &&
          (answers.mapsLink.trim()
            ? 'This is not a Google Maps link. Copy it from the Share button in Google Maps'
            : 'Share your location or paste a Google Maps link'),
        () => next(),
        'Continue',
        <>
          <p className="text-sm text-ink-muted">
            We check the roof or land on the map. We do not send this location to installers.
          </p>
          {answers.latitude === undefined ? (
            <>
              <button type="button" disabled={busy} onClick={locate} className="btn btn-outline">
                {isPump ? 'I am at the farm: use my location' : 'I am at the property: use my location'}
              </button>
              <div>
                <label htmlFor={`${formId}-maps-link`} className="block text-sm font-semibold">
                  Not there now? Paste a Google Maps link
                </label>
                <input
                  id={`${formId}-maps-link`}
                  type="text"
                  inputMode="url"
                  maxLength={2000}
                  placeholder="https://maps.app.goo.gl/…"
                  value={answers.mapsLink}
                  disabled={busy}
                  onChange={(e) => set({ mapsLink: e.target.value })}
                  className={`${FIELD} mt-2xs`}
                />
                <p className="mt-2xs text-sm text-ink-muted">
                  In Google Maps, press and hold on the {isPump ? 'farm' : 'property'}. Then press
                  Share and copy the link.
                </p>
              </div>
            </>
          ) : (
            <p role="status" className="text-sm font-semibold text-success">
              Location added.{' '}
              <button
                type="button"
                onClick={() => set({ latitude: undefined, longitude: undefined })}
                className="cursor-pointer text-action underline"
              >
                Remove
              </button>
            </p>
          )}
        </>
      )
    }),

    contact: () => ({
      title: 'Who should installers contact?',
      body: form(
        () =>
          (!answers.name.trim() && 'Enter your name') ||
          (!/^[6-9]\d{9}$/.test(phone) && 'Enter a 10-digit Indian mobile number') ||
          (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(answers.email.trim()) && 'Enter a valid email address') ||
          (!answers.consent && 'Please agree to share your details with installers'),
        () => next(),
        'Continue',
        <>
          {text('name', 'Name', { autoComplete: 'name', maxLength: 255 })}
          {text('phone', 'Mobile number', { type: 'tel', autoComplete: 'tel', maxLength: 20 })}
          {text('email', 'Email address', { type: 'email', autoComplete: 'email', maxLength: 255 })}
          <label className="flex cursor-pointer items-start gap-xs text-sm">
            <input
              type="checkbox"
              checked={answers.consent}
              onChange={(e) => set({ consent: e.target.checked })}
              className="mt-2xs size-4 shrink-0 accent-[var(--color-action)]"
            />
            <span className="text-ink-muted">
              I consent to Solar Vipani sharing my contact details
              {isPump ? ' and photo of the water source' : ' and electricity bill'} with solar
              installers in my area to follow up on my enquiry.
            </span>
          </label>
        </>
      )
    }),

    check_phone: () => ({
      title: 'Is this number correct?',
      body: (
        <div className="flex flex-col gap-md">
          <p className="ph-mask text-xl font-semibold tabular-nums">
            +91 {phone.slice(0, 5)} {phone.slice(5)}
          </p>
          <p className="text-sm text-ink-muted">Installers call you on this number.</p>
          <button type="button" disabled={busy} onClick={request} className="btn btn-primary">
            {busy ? 'Please wait…' : 'Yes, request quotes'}
          </button>
        </div>
      )
    }),

    done: () => ({
      title: result?.passed ? 'Check your email and confirm' : 'Your request is saved',
      body: (
        <div className="flex flex-col gap-md text-ink-muted">
          {result?.passed ? (
            <p>
              We sent an email to <strong className="ph-mask font-semibold text-ink">{answers.email}</strong>
              . Click “Confirm my request” in it. Then our team reviews your request and shares it
              with installers.
            </p>
          ) : (
            <p>We have not sent it to installers, because {result?.reasons.join(', and ')}.</p>
          )}
        </div>
      )
    })
  };

  function rooftopEstimate() {
    const cost = costRange(answers.systemKw);
    const forHome = answers.type === 'home' || propertyType(answers) === 'flat';
    const subsidy = centralSubsidy(answers.systemKw, forHome);
    return (
      <>
        <RangeField
          label="System size"
          value={answers.systemKw}
          readout={`${answers.systemKw} kW`}
          min={1}
          max={size.max}
          step={size.step}
          hint="We suggest a size from your bill. You can change it."
          onChange={(systemKw) => set({ systemKw })}
        />
        <dl className="divide-y divide-line border-t border-line pt-xs">
          <BreakdownRow label="Approximate cost" value={rupeesRange(cost)} />
          {subsidy > 0 ? (
            <>
              <BreakdownRow
                label="PM Surya Ghar subsidy"
                value={`- ${rupees(subsidy)}`}
                tone="credit"
              />
              <BreakdownRow
                label="Cost after subsidy"
                value={rupeesRange({ low: cost.low - subsidy, high: cost.high - subsidy })}
                tone="total"
              />
            </>
          ) : null}
          <BreakdownRow
            label="Monthly saving"
            value={`up to ${rupees(monthlySaving(answers.systemKw, bill, RATE_PER_UNIT))}`}
          />
        </dl>
      </>
    );
  }

  function pumpEstimate() {
    const hp = answers.pumpHp ?? 'not_sure';
    return (
      <>
        <dl className="border-t border-line pt-xs">
          <BreakdownRow
            label={hp === 'not_sure' ? 'Approximate cost, 3 to 5 HP' : `Approximate cost, ${hp} HP`}
            value={rupeesRange(PUMP_PRICING[hp]!)}
            tone="total"
          />
        </dl>
        <p className="text-sm text-ink-muted">
          For a complete system with a submersible pump, before subsidy. Subsidy depends on your
          state. Ask your installer what is open now.
        </p>
      </>
    );
  }

  const { title, body } = screens[step]();
  const canGoBack = index > 0 && step !== 'done';

  return (
    <div>
      {/* Only on the first screen: later ones ask for more than the estimate needs. */}
      {step === 'type' ? (
        <div className="mb-lg">
          <h2 className="text-xl">See your solar cost and subsidy</h2>
          <p className="mt-sm text-ink-muted">
            Answer a few questions to get an estimate. Then you can request quotes from installers
            in {place}. It is free.
          </p>
        </div>
      ) : null}
      <progress
        className="progress progress-primary w-full"
        value={index}
        max={steps.length - 1}
        aria-label="Progress"
      />
      <h2 ref={heading} tabIndex={-1} className="mt-md text-lg outline-none">
        {title}
      </h2>
      <div className="mt-md">{body}</div>
      {error ? (
        <p role="alert" className="mt-sm text-sm text-danger">
          {error}
        </p>
      ) : null}
      {canGoBack ? (
        <button
          type="button"
          disabled={busy}
          onClick={back}
          className="mt-md cursor-pointer text-sm text-action underline"
        >
          Back
        </button>
      ) : null}
    </div>
  );
}
