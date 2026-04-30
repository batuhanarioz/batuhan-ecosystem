import { Client } from 'pg';
import dotenv from 'dotenv';
import path from 'path';

// .env dosyasını tam yol belirterek yükle
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const client = new Client({
  connectionString: process.env.DATABASE_URL,
});

async function test() {
  console.log('🔍 Testing connection to:', process.env.DATABASE_URL);
  try {
    await client.connect();
    console.log('✅ Connection successful');
    const res = await client.query('SELECT 1 as result');
    console.log('Result:', res.rows[0]);
    await client.end();
  } catch (err: any) {
    console.error('❌ Connection failed:', err.message);
  }
}

test();