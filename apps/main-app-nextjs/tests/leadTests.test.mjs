import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passesLeadTests, requestQuotesSchema, startProjectSchema } from '@solar/validation';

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
  siteAddress: null
};
const pump = {
  ...home,
  propertyType: 'pump',
  monthlyBill: null,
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
  const typed = { ...home, latitude: null, longitude: null, siteAddress: '12 MG Road' };
  assert.deepEqual(failures(typed), []);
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

test('wants it now: within 3 months', () => {
  assert.deepEqual(failures({ ...home, installWhen: '1_to_3_months' }), []);
  for (const installWhen of ['later', 'not_sure', null]) {
    assert.deepEqual(failures({ ...home, installWhen }), ['time']);
  }
});

test('startProject accepts a weak lead but not a malformed one', () => {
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
    system_kw: 1
  };
  const ok = (change) => startProjectSchema.safeParse({ ...body, ...change }).success;
  assert.ok(ok({}));
  assert.ok(!ok({ phone: '+919876543210' }));
  assert.ok(!ok({ email: '' }));
  assert.ok(!ok({ marketing_consent: false }));
  assert.ok(!ok({ monthly_bill: undefined }));
  assert.ok(!ok({ property_type: 'boat' }));
  assert.ok(!ok({ property_type: 'flat' }));
  assert.ok(ok({ property_type: 'flat', has_roof_permission: false }));
  assert.ok(!ok({ property_type: 'pump' }));
  assert.ok(ok({ property_type: 'pump', pump_hp: 'not_sure', farm_has_grid: false }));
});

test('requestQuotes needs a full point or an address', () => {
  const reference_uuid = '3f0a1c52-7f4e-4b8e-9d55-0f6b0c7f1a11';
  const ok = (rest) => requestQuotesSchema.safeParse({ reference_uuid, ...rest }).success;
  assert.ok(ok({ latitude: 18.5, longitude: 73.8 }));
  assert.ok(ok({ site_address: '12 MG Road' }));
  assert.ok(!ok({}));
  assert.ok(!ok({ latitude: 18.5 }));
  assert.ok(!ok({ site_address: '   ' }));
});
