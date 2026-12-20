import assert from 'node:assert/strict';
import { test } from 'node:test';
import { googleMapsLink, passesLeadTests, requestQuotesSchema } from '@solar/validation';

const home = {
  phone: '9876543210',
  emailConfirmedAt: '2026-12-19T10:00:00Z',
  propertyType: 'home',
  ownership: 'owner',
  hasRoofPermission: null,
  monthlyBill: 2500,
  pumpHp: null,
  waterSource: null,
  borewellDepthFt: null,
  installWhen: 'within_1_month',
  latitude: 18.52,
  longitude: 73.85,
  siteAddress: null,
  billCloudinaryPublicId: 'electricity-bills/abc'
};
const pump = {
  ...home,
  propertyType: 'pump',
  monthlyBill: null,
  billCloudinaryPublicId: 'electricity-bills/well',
  pumpHp: '5',
  waterSource: 'borewell'
};

const failures = (lead) => passesLeadTests(lead).failures;

test('good leads pass', () => {
  assert.deepEqual(passesLeadTests(home), { passed: true, failures: [] });
  assert.deepEqual(failures({ ...home, propertyType: 'business' }), []);
  assert.deepEqual(failures({ ...home, propertyType: 'society', ownership: 'committee' }), []);
  assert.deepEqual(failures(pump), []);
});

test('real person: Indian mobile and confirmed email', () => {
  for (const phone of ['5876543210', '987654321', '98765432101', '+919876543210']) {
    assert.deepEqual(failures({ ...home, phone }), ['phone'], phone);
  }
  assert.deepEqual(failures({ ...home, emailConfirmedAt: null }), ['email']);
});

test('can install: the right person, and a location', () => {
  assert.deepEqual(failures({ ...home, ownership: 'neither' }), ['owner']);
  assert.deepEqual(failures({ ...home, ownership: 'committee' }), ['owner']);
  assert.deepEqual(failures({ ...home, propertyType: 'society' }), ['committee']);
  assert.deepEqual(failures({ ...home, latitude: null }), ['location']);
  const away = { ...home, latitude: null, longitude: null };
  assert.deepEqual(failures({ ...away, siteAddress: 'https://maps.app.goo.gl/aB3' }), []);
  assert.deepEqual(failures({ ...away, siteAddress: '12 MG Road' }), ['location']);
});

test('the electricity bill is a must, except for pumps', () => {
  for (const propertyType of ['home', 'business']) {
    const lead = { ...home, propertyType, billCloudinaryPublicId: null };
    assert.deepEqual(failures(lead), ['bill_photo']);
  }
});

test('only Google Maps links count as a location', () => {
  for (const link of [
    'https://maps.app.goo.gl/aB3',
    'https://goo.gl/maps/aB3',
    'https://www.google.com/maps/place/Pune/@18.5,73.8,15z',
    'https://www.google.com/maps?q=18.5,73.8',
    'https://google.co.in/maps/@18.5,73.8,15z',
    'https://maps.google.com/?q=18.5,73.8'
  ]) {
    assert.equal(googleMapsLink(link), link);
    assert.equal(googleMapsLink(`My house\n${link} `), link);
  }
  for (const text of [
    null,
    '',
    '12 MG Road',
    'https://maps.app.goo.gl/',
    'https://www.google.com/search?q=pune',
    'https://www.google.com.evil.test/maps/x',
    'https://evil.test/maps.app.goo.gl/x',
    'javascript:alert(1)'
  ]) {
    assert.equal(googleMapsLink(text), null, text);
  }
});

test('a flat owner passes only with permission to use the roof', () => {
  const flat = { ...home, propertyType: 'flat' };
  assert.deepEqual(failures({ ...flat, hasRoofPermission: true }), []);
  assert.deepEqual(failures({ ...flat, hasRoofPermission: false }), ['roof']);
  assert.deepEqual(failures(flat), ['roof']);
});

test('worth installing: bill of 1,000 or more', () => {
  assert.deepEqual(failures({ ...home, monthlyBill: 1000 }), []);
  assert.deepEqual(failures({ ...home, monthlyBill: 999 }), ['bill']);
  assert.deepEqual(failures({ ...home, monthlyBill: null }), ['bill']);
});

test('worth installing: pumps need water details and HP, not a bill', () => {
  assert.deepEqual(failures({ ...pump, waterSource: null, borewellDepthFt: 300 }), []);
  assert.deepEqual(failures({ ...pump, waterSource: null }), ['water']);
  assert.deepEqual(failures({ ...pump, pumpHp: 'not_sure' }), []);
  assert.deepEqual(failures({ ...pump, pumpHp: null }), ['pump']);
});

test('a photo of the water source is a must for pumps', () => {
  assert.deepEqual(failures({ ...pump, billCloudinaryPublicId: null }), ['water_photo']);
});

test('wants it now: within 3 months', () => {
  assert.deepEqual(failures({ ...home, installWhen: '1_to_3_months' }), []);
  for (const installWhen of ['later', 'not_sure', null]) {
    assert.deepEqual(failures({ ...home, installWhen }), ['time']);
  }
});

test('requestQuotes accepts a weak lead but not a malformed one', () => {
  const body = {
    property_type: 'home',
    name: 'Asha',
    phone: '9876543210',
    email: 'asha@example.com',
    postalCode: '411001',
    ownership: 'neither',
    install_when: 'later',
    marketing_consent: true,
    monthly_bill: 300,
    system_kw: 1,
    latitude: 18.5,
    longitude: 73.8
  };
  const ok = (change) => requestQuotesSchema.safeParse({ ...body, ...change }).success;
  assert.ok(ok({}));
  assert.ok(!ok({ phone: '+919876543210' }));
  assert.ok(!ok({ email: '' }));
  assert.ok(!ok({ marketing_consent: false }));
  assert.ok(!ok({ monthly_bill: undefined }));
  assert.ok(!ok({ property_type: 'boat' }));
  assert.ok(!ok({ property_type: 'flat' }));
  assert.ok(ok({ property_type: 'flat', has_roof_permission: false }));
  assert.ok(!ok({ property_type: 'pump' }));
  const pumpBody = { property_type: 'pump', pump_hp: 'not_sure', farm_has_grid: false };
  assert.ok(!ok(pumpBody));
  assert.ok(!ok({ ...pumpBody, pump_payment: 'maybe' }));
  for (const pump_payment of ['full_cost', 'subsidy_applied', 'subsidy_not_applied']) {
    assert.ok(ok({ ...pumpBody, pump_payment }));
  }
  // A full point or a Google Maps link.
  assert.ok(!ok({ latitude: null }));
  assert.ok(!ok({ latitude: null, maps_link: '12 MG Road' }));
  assert.ok(ok({ latitude: null, longitude: null, maps_link: 'https://maps.app.goo.gl/aB3' }));
});
