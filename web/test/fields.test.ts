import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldsOf, safeLink } from '../src/chat/fields.ts';

const form = (properties: object, required: string[] = [], property_order?: string[]) => fieldsOf({ requested_schema: { type: 'object', properties, required }, property_order });

test('reads every kind of field, in the order of the server', () => {
  const fields = form(
    {
      count: { type: 'integer', minimum: 1, maximum: 9, default: 3 },
      name: { type: 'string', title: 'Name', description: 'On the invoice', minLength: 2, maxLength: 20 },
      open: { type: 'boolean', default: true },
      size: { type: 'string', enum: ['s', 'm'], enumNames: ['Small', 'Medium'] },
      colour: { type: 'string', oneOf: [{ const: 'r', title: 'Red' }] },
      days: { type: 'array', items: { type: 'string', enum: ['Mon', 'Tue'] }, minItems: 1 },
      tags: { type: 'array', items: { anyOf: [{ const: 'a', title: 'First' }] } },
      mail: { type: 'string', format: 'email' },
    },
    ['name'],
    ['name', 'count'],
  )!;
  assert.deepEqual(fields.map((f) => `${f.name}:${f.kind}`), ['name:text', 'count:number', 'open:flag', 'size:one', 'colour:one', 'days:many', 'tags:many', 'mail:text']);
  assert.deepEqual([fields[0]!.required, fields[0]!.title, fields[0]!.min, fields[1]!.whole, fields[1]!.start, fields[1]!.required], [true, 'Name', 2, true, 3, false]);
  assert.deepEqual([fields[3]!.options, fields[4]!.options, fields[6]!.options], [[['s', 'Small'], ['m', 'Medium']], [['r', 'Red']], [['a', 'First']]]);
  assert.equal(fields[7]!.format, 'email');
});

test('refuses a form with something unknown in it', () => {
  assert.deepEqual(form({}), []);
  for (const odd of [{ type: 'object' }, { type: 'array', items: { type: 'object' } }, { type: 'array' }, { type: 'number', enum: [1] }, { type: 'string', enum: [] }, { type: 'string', oneOf: [{}] }, {}, null]) assert.equal(form({ odd }), null, JSON.stringify(odd));
  assert.equal(form({}, ['missing']), null);
  assert.equal(fieldsOf({}), null);
});

test('opens only plain https addresses', () => {
  assert.equal(safeLink('https://example.com/a?b=1')?.href, 'https://example.com/a?b=1');
  for (const bad of ['http://example.com', 'https://bank.com@evil.com', 'javascript:alert(1)', 'file:///c:/a', 'example.com', '', undefined]) assert.equal(safeLink(bad), null, String(bad));
});
