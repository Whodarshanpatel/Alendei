function parseOrderDetails(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { errors: ['Request body must be a JSON object.'] };
  }

  const customerName =
    typeof body.customerName === 'string' ? body.customerName.trim() : '';
  const customerEmail =
    typeof body.customerEmail === 'string' ? body.customerEmail.trim() : '';
  const items = Array.isArray(body.items) ? body.items : [];

  if (!customerName) {
    errors.push('customerName is required.');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    errors.push('A valid customerEmail is required.');
  }

  if (items.length === 0) {
    errors.push('At least one item is required.');
  }

  const parsedItems = items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`items[${index}] must be an object.`);
      return { productName: '', quantity: 0, unitPrice: 0 };
    }

    const productName =
      typeof item.productName === 'string' ? item.productName.trim() : '';
    const quantity = item.quantity;
    const unitPrice = item.unitPrice;

    if (!productName) {
      errors.push(`items[${index}].productName is required.`);
    }
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) {
      errors.push(`items[${index}].quantity must be a positive whole number.`);
    }
    if (typeof unitPrice !== 'number' || !Number.isFinite(unitPrice) || unitPrice < 0) {
      errors.push(`items[${index}].unitPrice must be a non-negative number.`);
    }

    return { productName, quantity, unitPrice };
  });

  if (errors.length > 0) {
    return { errors };
  }

  const totalAmount = Number(
    parsedItems
      .reduce((total, item) => total + item.quantity * item.unitPrice, 0)
      .toFixed(2)
  );
  if (!Number.isFinite(totalAmount)) {
    return { errors: ['Calculated order total must be a finite number.'] };
  }

  return {
    errors,
    details: { customerName, customerEmail, items: parsedItems, totalAmount }
  };
}

module.exports = parseOrderDetails;
