# 🚀 Batuhan Microservices Ecosystem

[![Batuhan CI Pipeline](https://github.com/batuhanarioz/batuhan-ecosystem/actions/workflows/main.yml/badge.svg)](https://github.com/batuhanarioz/batuhan-ecosystem/actions)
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

## 🧠 Architectural Rationale: The "Why" Behind the "How"

This project is a deep-dive into distributed systems. Below are the engineering decisions made to ensure scalability, resilience, and data consistency.

### 1. Data Consistency: Why Saga (Choreography)?
*   **The Problem:** In microservices, we cannot use traditional ACID transactions across different databases (e.g., Order's PostgreSQL and Stock's MongoDB).
*   **The Solution:** We implement the **Saga Pattern via Choreography**. Each service publishes an event to RabbitMQ, and the next service reacts to it. 
*   **Why not Orchestration?** Choreography avoids a "God Service" (central orchestrator) and keeps services decoupled.
*   **Compensation:** If Payment fails, a `PAYMENT_FAILED` event triggers a rollback (compensation logic) in the Order and Stock services to ensure eventual consistency.

### 2. Reliable Messaging: Why Transactional Outbox?
*   **The Problem (Dual-Write):** If we update the DB and then call `publish()`, but the broker is down or the network fails, we have an "Order" in the DB but no "Event" in the system.
*   **The Solution:** Within the same DB transaction, we save the **Order** and a **Message** in an `outbox` table. 
*   **Guarantee:** A background worker (Outbox Processor) polls the table and ensures the message is published to RabbitMQ. This provides **At-Least-Once Delivery** guarantees.

### 3. Resilience: Why Circuit Breakers & Rate Limiting?
*   **The Problem (Cascading Failures):** If the Stock service is slow or down, the Gateway might hang waiting for a response, eventually exhausting its own resources.
*   **The Solution:** We use the **Circuit Breaker Pattern (Opossum)** at the Gateway. 
*   **Mechanism:** If failure rates hit 50%, the circuit "trips" and immediately returns a fallback response, preventing the Gateway from crashing and giving the Stock service time to recover.

### 4. Polyglot Persistence: Choosing the Right Tool
*   **PostgreSQL (Order):** Used for transactional integrity. Orders need strict schemas and strong ACID properties.
*   **MongoDB (Stock):** Used for high-speed read/write and flexible product schemas.
*   **Redis:** Used for distributed locking and caching stock levels to prevent over-selling in high-traffic scenarios.

### 5. Observability: Distributed Tracing
*   **Correlation IDs:** Every request is assigned a unique `Correlation-ID` at the Gateway. This ID is passed through RabbitMQ to all services, allowing us to trace a single request's journey across the entire ecosystem via logs.

---

## ✨ Key Features

- **Distributed Transactions (Saga Pattern):** Managed via choreography to ensure consistency across Order, Stock, and Payment services.
- **Transactional Outbox:** Guaranteed event delivery using Prisma transactions to prevent data loss between DB and RabbitMQ.
- **Resilience Hub:** API Gateway implemented with **Circuit Breakers** and **Rate Limiting**.
- **Premium Showcase Dashboard:** A simulated & live visualizer to demonstrate system logic to stakeholders. [View Showcase](https://batuhan-ecosystem.vercel.app)
- **Unified API Docs:** Swagger (OpenAPI) documentation served centrally from the Gateway.
- **Observability Ready:** Integrated Prometheus and Grafana for real-time monitoring.

---

## 🛠️ Tech Stack

- **Backend:** Node.js 20+, TypeScript, Express.js
- **Databases:** PostgreSQL (Prisma), MongoDB (Mongoose), Redis
- **Messaging:** RabbitMQ (Asynchronous Event-Driven)
- **Monitoring:** Prometheus, Grafana, Winston Logging
- **Testing:** Jest, Supertest (Saga Integration Suite)
- **DevOps:** Docker, GitHub Actions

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
```bash
# Easy start for all services
npm run start:dev # (Custom script in root package.json)
```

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
