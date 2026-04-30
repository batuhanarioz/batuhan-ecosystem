# 🚀 Batuhan Microservices Ecosystem

[![Batuhan CI Pipeline](https://github.com/USER_NAME/REPO_NAME/actions/workflows/main.yml/badge.svg)](https://github.com/USER_NAME/REPO_NAME/actions)
![Node.js](https://img.shields.io/badge/Node.js-20.x-green?style=for-the-badge&logo=node.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?style=for-the-badge&logo=typescript)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-3.x-orange?style=for-the-badge&logo=rabbitmq)
![Docker](https://img.shields.io/badge/Docker-Enabled-blue?style=for-the-badge&logo=docker)

A production-grade, event-driven microservices architecture demonstrating high-level backend patterns: **Saga (Choreography)**, **Transactional Outbox**, and **Resilience Hub (Circuit Breaker)**.

---

## 🏗️ System Architecture

```mermaid
graph TD
    Client[Client / Dashboard] --> Gateway[API Gateway / Resilience Hub]
    
    subgraph "Core Services"
        Gateway --> Auth[Auth Service]
        Gateway --> Order[Order Service]
        Gateway --> Stock[Stock Service]
        Gateway --> Payment[Payment Service]
    end

    subgraph "Event Bus"
        Order -- "ORDER_CREATED" --> RabbitMQ((RabbitMQ))
        RabbitMQ -- "Distribute" --> Stock
        Stock -- "STOCK_RESERVED" --> RabbitMQ
        RabbitMQ -- "Distribute" --> Payment
        Payment -- "PAYMENT_COMPLETED" --> RabbitMQ
        RabbitMQ -- "Saga Finalize" --> Order
    end

    subgraph "Infrastructure"
        Order --> PSQL[(PostgreSQL)]
        Stock --> Mongo[(MongoDB)]
        Stock --> Redis[(Redis Cache)]
        Gateway --> Socket[WebSocket Bridge]
    end
```

---

## ✨ Key Features

- **Distributed Transactions (Saga Pattern):** Managed via choreography to ensure consistency across Order, Stock, and Payment services.
- **Transactional Outbox:** Guaranteed event delivery using Prisma transactions to prevent data loss between DB and RabbitMQ.
- **Resilience Hub:** API Gateway implemented with **Circuit Breakers (Opossum)** and **Rate Limiting** to protect services from cascading failures.
- **Premium Saga Visualizer:** A live, real-time dashboard built with Tailwind & Socket.io to visualize the distributed flow.
- **Unified API Docs:** Swagger (OpenAPI) documentation served centrally from the Gateway.
- **Observability Ready:** Structured logging with Winston and Correlation IDs for distributed tracing.

---

## 🛠️ Tech Stack

- **Backend:** Node.js, TypeScript, Express.js
- **Databases:** PostgreSQL (Prisma), MongoDB (Mongoose), Redis (Caching)
- **Messaging:** RabbitMQ (Asynchronous Event-Driven)
- **Monitoring:** ElasticSearch & Kibana (Search & Analytics)
- **Testing:** Jest, Supertest (Integration & Saga Testing)
- **DevOps:** Docker, GitHub Actions (CI/CD)

---

## 🚀 Getting Started

### 1. Prerequisites
- Docker & Docker Compose
- Node.js (v20+)

### 2. Launch Infrastructure
```bash
docker compose up -d
```

### 3. Start Services
Run `npm install` and `npm run dev` in each service directory, or use a process manager:
```bash
# Gateway
cd services/api-gateway && npm run dev
# Order
cd services/order-service && npm run dev
# ... (Repeat for others)
```

### 4. Access
- **Dashboard:** [http://localhost:9999](http://localhost:9999)
- **API Docs:** [http://localhost:9999/api-docs](http://localhost:9999/api-docs)

---

## 🧪 Testing & CI

This project includes a robust integration suite that validates the entire Saga orchestration.

```bash
npm test # Runs Saga E2E flows (Success & Failure cases)
```

The **CI Pipeline** (GitHub Actions) automatically runs these tests on every push, ensuring the ecosystem's reliability.

---

## 📄 License
MIT
