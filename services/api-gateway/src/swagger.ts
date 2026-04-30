import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { Express } from 'express';

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Nexus Microservices API',
      version: '1.0.0',
      description: 'API Documentation for the Nexus Microservices Ecosystem',
      contact: {
        name: 'Nexus Team'
      }
    },
    servers: [
      {
        url: 'http://localhost:9999',
        description: 'API Gateway'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    }
  },
  apis: ['./src/index.ts', './src/swagger-docs/*.yaml'] // We can add separate docs later
};

const specs = swaggerJsdoc(options);

export const setupSwagger = (app: Express) => {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs));
};
