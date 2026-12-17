export interface OrderItem {
  productName: string;
  quantity: number;
  unitPrice: number;
}

export interface OrderDetails {
  customerName: string;
  customerEmail: string;
  items: OrderItem[];
}

export interface Order extends OrderDetails {
  _id: string;
  totalAmount: number;
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  createdAt: string;
  updatedAt: string;
}
