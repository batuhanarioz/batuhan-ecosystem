import winston from 'winston';
import { AsyncLocalStorage } from 'async_hooks';
import { z, ZodSchema } from 'zod';
import { Request, Response, NextFunction, Express } from 'express';
import { Registry, collectDefaultMetrics, Counter, Histogram } from 'prom-client';

// 1. Correlation Context
export const correlationStore = new AsyncLocalStorage<string>();

const { combine, timestamp, json, colorize, printf } = winston.format;

const consoleFormat = printf((info: any) => {
    const { level, message, timestamp, service, correlationId } = info;
    return `${timestamp} [${service}] [${level}] [ID:${correlationId || 'N/A'}]: ${message}`;
});

export const createLogger = (serviceName: string) => {
    return winston.createLogger({
        level: 'info',
        defaultMeta: { service: serviceName },
        format: combine(
            timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
            json()
        ),
        transports: [
            new winston.transports.Console({
                format: combine(
                    colorize(),
                    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
                    winston.format((info: any) => {
                        info.correlationId = correlationStore.getStore();
                        return info;
                    })(),
                    consoleFormat
                )
            })
        ]
    });
};

// 2. Graceful Shutdown Manager
export class ShutdownManager {
    private static items: Array<() => Promise<void>> = [];

    static register(name: string, cleanupFn: () => Promise<void>) {
        this.items.push(async () => {
            console.log(`🧹 Cleaning up: ${name}...`);
            await cleanupFn();
        });
    }

    static listen(logger: winston.Logger) {
        const shutdown = async (signal: string) => {
            logger.warn(`🛑 Received ${signal}. Starting graceful shutdown...`);

            setTimeout(() => {
                logger.error('❌ Shutdown timed out, forcing exit.');
                process.exit(1);
            }, 10000);

            for (const item of this.items) {
                try {
                    await item();
                } catch (err) {
                    logger.error(`Error during cleanup: ${(err as Error).message}`);
                }
            }

            logger.info('✅ Graceful shutdown completed. Goodbye!');
            process.exit(0);
        };

        process.on('SIGTERM', () => shutdown('SIGTERM'));
        process.on('SIGINT', () => shutdown('SIGINT'));
    }
}

// 3. Correlation Middleware
export const correlationMiddleware = (req: any, res: any, next: any) => {
    const correlationId = req.headers['x-correlation-id'] || `req-${Math.random().toString(36).substr(2, 9)}`;
    correlationStore.run(correlationId, () => {
        next();
    });
};

// 🛡️ 4. Validation Middleware (ZOD)
export const validate = (schema: ZodSchema) => (req: Request, res: Response, next: NextFunction) => {
    try {
        schema.parse(req.body);
        next();
    } catch (error) {
        if (error instanceof z.ZodError) {
            return res.status(400).json({
                message: 'Validation Failed',
                errors: error.issues.map((err: z.ZodIssue) => ({
                    path: err.path.join('.'),
                    message: err.message
                }))
            });
        }
        next(error);
    }
};

// 📦 5. Common Schemas
export const Schemas = {
    order: {
        create: z.object({
            productId: z.string().min(3, "Product ID is too short"),
            quantity: z.number().int().positive("Quantity must be a positive integer"),
            totalAmount: z.number().positive("Total amount must be positive"),
            userId: z.string().optional()
        })
    },
    stock: {
        refill: z.object({
            productId: z.string(),
            quantity: z.number().int().positive()
        })
    },
    auth: {
        login: z.object({
            email: z.string().email("Invalid email format"),
            password: z.string().min(4, "Password must be at least 4 characters")
        }),
        register: z.object({
            email: z.string().email(),
            password: z.string().min(4)
        })
    }
};

// 📈 6. Prometheus Observability
export const metricsRegistry = new Registry();
collectDefaultMetrics({ register: metricsRegistry });

export const httpRequestCounter = new Counter({
    name: 'http_requests_total',
    help: 'Total number of HTTP requests',
    labelNames: ['method', 'route', 'status', 'service'],
    registers: [metricsRegistry]
});

export const httpRequestDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Duration of HTTP requests in seconds',
    labelNames: ['method', 'route', 'status', 'service'],
    registers: [metricsRegistry]
});

export const metricsMiddleware = (serviceName: string) => (req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = (Date.now() - start) / 1000;
        const route = req.route ? req.route.path : req.path;
        httpRequestCounter.inc({ method: req.method, route, status: res.statusCode, service: serviceName });
        httpRequestDuration.observe({ method: req.method, route, status: res.statusCode, service: serviceName }, duration);
    });
    next();
};

export const setupMetrics = (app: any, serviceName: string) => {
    app.use(metricsMiddleware(serviceName));
    app.get('/metrics', async (req: Request, res: Response) => {
        res.set('Content-Type', metricsRegistry.contentType);
        res.end(await metricsRegistry.metrics());
    });
};
