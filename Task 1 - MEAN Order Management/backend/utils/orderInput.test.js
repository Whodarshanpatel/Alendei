const test = require('node:test');
const assert = require('node:assert/strict');
const parseOrderDetails = require('./orderInput');

test('validates order details and calculates total from all items', () => {
  const result = parseOrderDetails({
    customerName: ' Alex Morgan ',
    customerEmail: 'alex@example.com',
    items: [
      { productName: 'Lamp', quantity: 2, unitPrice: 24.5 },
      { productName: 'Bulb', quantity: 1, unitPrice: 5 }
    ]
  });

  assert.deepEqual(result.errors, []);
  assert.equal(result.details.customerName, 'Alex Morgan');
  assert.equal(result.details.totalAmount, 54);
});

test('rejects non-object bodies and invalid item values', () => {
  assert.ok(parseOrderDetails(null).errors.length > 0);

  const result = parseOrderDetails({
    customerName: 'Alex',
    customerEmail: 'alex@example.com',
    items: [{ productName: 'Lamp', quantity: '2', unitPrice: -1 }]
  });

  assert.ok(result.errors.some((error) => error.includes('quantity')));
  assert.ok(result.errors.some((error) => error.includes('unitPrice')));
  assert.equal(result.details, undefined);
});
