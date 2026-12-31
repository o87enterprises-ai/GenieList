import test from 'node:test';
import assert from 'node:assert/strict';
import { statedFacts } from '../../worker/facts.js';

const SAID = 'Make a draft tour. Address: 100 Test Street, Exampleville. Price $500,000, 4 beds, 3 baths, 2,000 square feet.';

test('a made-up ZIP and kind of home are dropped, and counts the model left out are put back', () => {
  // what a real model answered to SAID
  const got = statedFacts({ address: '100 Test Street', city: 'Exampleville', zip: '12345', price: '500000', type: 'House' }, SAID);
  assert.deepEqual(got, { address: '100 Test Street', city: 'Exampleville', price: '500000', beds: '4', baths: '3', sqft: '2000' });
});

test('facts said in other ways are kept', () => {
  const said = 'Condo at 12 Oak Ave, Tigard 97224, three bed, 2.5 bath, $1.2M, HOA 450, call 503-555-0100';
  const args = { address: '12 Oak Avenue', city: 'Tigard', zip: '97224', beds: '3', baths: '2.5', price: '1200000', hoa: '450', type: 'Condo', phone: '(503) 555-0100' };
  assert.deepEqual(statedFacts(args, said), args);
  assert.equal(statedFacts({ price: '750000' }, 'asking 750k').price, '750000');
});

test('wrong numbers are dropped, not kept', () => {
  const got = statedFacts({ price: '550000', beds: '5', built: '1998' }, SAID);
  assert.deepEqual(got, { beds: '4', baths: '3', sqft: '2000' });
});

test('an earlier message counts only for the same address', () => {
  assert.equal(statedFacts({ address: '100 Test Street' }, 'go ahead', [SAID]).beds, '4');
  assert.equal(statedFacts({ address: '9 Other Road' }, 'now 9 Other Road', [SAID]).beds, undefined);
});
