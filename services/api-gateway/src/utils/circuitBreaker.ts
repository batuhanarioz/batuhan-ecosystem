import CircuitBreaker from 'opossum';
import { createLogger } from '@batuhan/common';

const logger = createLogger('api-gateway-breaker');

const options = {
  timeout: 3000,
  errorThresholdPercentage: 50,
  resetTimeout: 10000
};

export const createBreaker = (action: (...args: any[]) => Promise<any>, serviceName: string) => {
  const breaker = new CircuitBreaker(action, options);

  breaker.on('open', () => logger.warn(`🔥 [Circuit Breaker] OPEN: ${serviceName} is failing. Requests blocked.`));
  breaker.on('halfOpen', () => logger.info(`🟡 [Circuit Breaker] HALF-OPEN: Testing ${serviceName} recovery...`));
  breaker.on('close', () => logger.info(`✅ [Circuit Breaker] CLOSED: ${serviceName} recovered. Traffic resumed.`));

  breaker.fallback(() => ({
    status: 503,
    message: `${serviceName} is currently unavailable. Please try again later (Circuit Breaker Fallback).`
  }));

  return breaker;
};
