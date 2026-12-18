export const env = {
  currency: 'IDR',
  taxRate: 0.11,
  paymentGateway: 'midtrans',
};

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}
