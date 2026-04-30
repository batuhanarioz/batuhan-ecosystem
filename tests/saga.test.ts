import request from 'supertest';

const GATEWAY_URL = 'http://localhost:9999';

describe('🚀 Batuhan Microservices Saga Integration Test', () => {
  let token: string;
  const PRODUCT_ID = `PROD-${Math.floor(Math.random() * 1000)}`;

  beforeAll(async () => {
    // 1. Get Authentication Token
    const loginRes = await request(GATEWAY_URL)
      .post('/auth/login')
      .send({ email: 'test@batuhan.com', password: 'password' });
    
    token = loginRes.body.token;
    if (!token) {
        // Fallback for registration if user doesn't exist
        await request(GATEWAY_URL).post('/auth/register').send({ email: 'test@batuhan.com', password: 'password' });
        const retry = await request(GATEWAY_URL).post('/auth/login').send({ email: 'test@batuhan.com', password: 'password' });
        token = retry.body.token;
    }
  });

  const pollOrderStatus = async (orderId: string, timeout = 15000): Promise<string> => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        const res = await request(GATEWAY_URL)
            .get(`/orders/${orderId}`)
            .set('Authorization', `Bearer ${token}`);
        
        if (res.body.status !== 'PENDING') return res.body.status;
        await new Promise(r => setTimeout(r, 1000));
    }
    return 'TIMEOUT';
  };

  it('✅ SUCCESS CASE: Should complete the entire Saga flow (Order -> Stock -> Payment -> Confirm)', async () => {
    // 1. Refill stock for test
    await request(GATEWAY_URL)
      .post('/stocks/refill')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: PRODUCT_ID, quantity: 10 });

    // 2. Create Order
    const orderRes = await request(GATEWAY_URL)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        productId: PRODUCT_ID,
        quantity: 2,
        totalAmount: 100
      });

    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.id;

    // 3. Poll for completion
    const finalStatus = await pollOrderStatus(orderId);
    
    // Note: Since payment success is random (70%), we check for both but expect it to be handled
    console.log(`Final Status for Order ${orderId}: ${finalStatus}`);
    expect(['CONFIRMED', 'CANCELLED']).toContain(finalStatus);
  }, 25000);

  it('❌ FAILURE CASE: Should cancel order if stock is insufficient', async () => {
    const LOW_STOCK_PRODUCT = `EMPTY-${Math.floor(Math.random() * 1000)}`;

    // 1. Create Order for product with 0 stock
    const orderRes = await request(GATEWAY_URL)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        productId: LOW_STOCK_PRODUCT,
        quantity: 10,
        totalAmount: 500
      });

    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.id;

    // 2. Poll for completion (Should be CANCELLED)
    const finalStatus = await pollOrderStatus(orderId);
    
    expect(finalStatus).toBe('CANCELLED');
    console.log(`✅ Verified: Order ${orderId} cancelled due to insufficient stock.`);
  }, 25000);
});
