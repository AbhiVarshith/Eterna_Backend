# Order Execution Engine

A high-performance DEX order execution engine for Solana with intelligent routing between Raydium and Meteora, real-time WebSocket status updates, and robust queue management.

![Architecture](https://img.shields.io/badge/Architecture-Microservices-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-green)
![Tests](https://img.shields.io/badge/Tests-14%2B-success)

## 🎯 Order Type: Market Orders

**Why Market Orders?**
- ✅ Simplest execution flow - immediate execution at current market price
- ✅ Best for demonstrating DEX routing - showcases real-time price comparison
- ✅ Clear extensibility path for other order types

**Extension Strategy:**
- **Limit Orders**: Add a periodic job that monitors DEX prices and triggers execution when the target price is reached, reusing the same routing engine
- **Sniper Orders**: Subscribe to Raydium/Meteora pool creation events and trigger immediate execution when the target token pool is detected

## 🏗️ Architecture

```mermaid
flowchart TB
    Client[Client] -->|POST /api/orders/execute| API[Fastify API]
    API -->|WebSocket Upgrade| WS[WebSocket Manager]
    API -->|Create Order| DB[(PostgreSQL)]
    API -->|Enqueue| Queue[BullMQ Queue]
    Queue -->|Process| Worker[Order Worker]
    Worker -->|Fetch Quotes| Raydium[Raydium Router]
    Worker -->|Fetch Quotes| Meteora[Meteora Router]
    Worker -->|Select Best| Router[DEX Router]
    Router -->|Execute Swap| DEX[Selected DEX]
    Worker -->|Update Status| DB
    Worker -->|Broadcast Updates| WS
    WS -->|Real-time Status| Client
    Queue -.->|State| Redis[(Redis)]
```

## ⚡ Key Features

- **Intelligent DEX Routing**: Parallel quote fetching from Raydium and Meteora with automatic best execution selection
- **Real-time WebSocket Updates**: Live order status streaming (pending → routing → building → submitted → confirmed)
- **Robust Queue Management**: BullMQ with 10 concurrent workers, 100 orders/minute throughput
- **Exponential Backoff Retry**: Up to 3 retry attempts with exponential backoff for failed orders
- **Comprehensive Logging**: Detailed logging of routing decisions and execution flow
- **Mock DEX Implementation**: Realistic simulation with network delays and price variance for development

## 📋 Requirements

- Node.js >= 18.0.0
- PostgreSQL 14+
- Redis 7+
- Docker & Docker Compose (for local development)

## 🚀 Quick Start

### 1. Clone and Install

```bash
cd order-execution-engine
npm install
```

### 2. Copy Environment Variables

```bash
cp .env.example .env
# Edit .env with your configuration (defaults work for local development)
```

### 3. Start Infrastructure

```bash
# Start PostgreSQL and Redis with Docker
docker-compose up -d

# Verify services are running
docker-compose ps
```

### 4. Run the Server

```bash
# Development mode (with hot reload)
npm run dev

# Production mode
npm run build
npm start
```

Server will be available at `http://localhost:3000`

## 📡 API Endpoints

### Create and Execute Order (WebSocket)

```bash
# Connect via WebSocket to submit order
wscat -c ws://localhost:3000/api/orders/execute

# Send order payload
{
  "tokenIn": "SOL",
  "tokenOut": "USDC",
  "amount": 1.5
}

# You'll receive real-time status updates:
# 1. { "type": "order_created", "orderId": "..." }
# 2. { "orderId": "...", "status": "pending", ... }
# 3. { "orderId": "...", "status": "routing", ... }
# 4. { "orderId": "...", "status": "building", ... }
# 5. { "orderId": "...", "status": "submitted", ... }
# 6. { "orderId": "...", "status": "confirmed", "details": { "txHash": "...", "price": ... } }
```

### Get Order Details

```bash
GET /api/orders/:orderId

# Example Response
{
  "id": "abc123",
  "tokenIn": "SOL",
  "tokenOut": "USDC",
  "amount": 1.5,
  "status": "confirmed",
  "selectedDex": "raydium",
  "executedPrice": 100.25,
  "txHash": "0x...",
  "createdAt": "2024-01-01T00:00:00Z",
  "confirmedAt": "2024-01-01T00:00:03Z"
}
```

### List Recent Orders

```bash
GET /api/orders?limit=10&status=confirmed

# Response
{
  "orders": [...]
}
```

### Get System Metrics

```bash
GET /api/orders/metrics

# Response
{
  "queue": {
    "waiting": 5,
    "active": 10,
    "completed": 1234,
    "failed": 2
  },
  "websocket": {
    "totalConnections": 8
  }
}
```

## 🧪 Testing

```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Watch mode
npm run test:watch
```

**Test Coverage:**
- ✅ DEX Router: Quote fetching, price comparison, routing logic
- ✅ Order Validation: Input validation and edge cases
- ✅ Queue Behavior: Concurrency, retry logic, rate limiting
- ✅ WebSocket: Connection management, broadcasting, cleanup

Total: **14+ tests** covering routing logic, queue behavior, and WebSocket lifecycle

## 🎬 Demo Video

> 📹 **[Watch Demo Video](https://youtube.com/your-video-link)** (Coming Soon)
>
> Shows:
> - Submitting 3-5 orders simultaneously
> - Real-time WebSocket status updates
> - DEX routing decisions in logs
> - Queue processing multiple orders

## 🚢 Deployment

### Deploy to Railway

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login
railway login

# Deploy
railway up
```

### Deploy to Render

1. Create new Web Service on Render
2. Connect your GitHub repository
3. Set environment variables from `.env.example`
4. Deploy!

**Production URL**: `https://your-app.railway.app` (Coming Soon)

## 🔧 Configuration

Key environment variables:

```env
# Queue Configuration
MAX_CONCURRENT_ORDERS=10      # Max concurrent order processing
ORDERS_PER_MINUTE=100          # Rate limit
MAX_RETRY_ATTEMPTS=3           # Max retries before failure

# DEX Configuration
SLIPPAGE_TOLERANCE=0.01        # 1% slippage tolerance

# Mock Settings
MOCK_QUOTE_DELAY_MS=200        # Simulated quote fetch delay
MOCK_EXECUTION_MIN_MS=2000     # Min execution time
MOCK_EXECUTION_MAX_MS=3000     # Max execution time
```

## 📊 Order Lifecycle

```
PENDING
  ↓
ROUTING (Comparing Raydium vs Meteora quotes)
  ↓
BUILDING (Creating transaction)
  ↓
SUBMITTED (Transaction sent to network)
  ↓
CONFIRMED (Transaction successful) or FAILED (Error occurred)
```

## 🔍 DEX Routing Logic

1. **Parallel Quote Fetching**: Simultaneously fetch quotes from Raydium and Meteora
2. **Fee-Adjusted Comparison**: Compare net output amounts after fees
   - Raydium: 0.3% trading fee
   - Meteora: 0.2% trading fee
3. **Best Execution**: Select DEX with highest output amount
4. **Logging**: Log routing decision with price difference and reason

## 📁 Project Structure

```
src/
├── db/              # Database connection and schema
├── dex/             # DEX router and mock implementations
├── queue/           # BullMQ queue and worker
├── routes/          # Fastify API routes
├── services/        # Business logic (order service)
├── types/           # TypeScript type definitions
├── websocket/       # WebSocket connection manager
└── server.ts        # Main server entry point

tests/
├── unit/            # Unit tests (router, validation)
└── integration/     # Integration tests (queue, websocket)
```

## 📦 Postman Collection

Import `postman/order-execution.postman_collection.json` for ready-to-use API examples.

## 🤝 Development

### Adding Real DEX Integration

To replace mock implementation with real Raydium/Meteora SDKs:

1. Install SDKs:
   ```bash
   npm install @raydium-io/raydium-sdk-v2 @meteora-ag/dynamic-amm-sdk
   ```

2. Replace `src/dex/mock-router.ts` with real SDK calls (see implementation plan for examples)

3. Update environment to use devnet:
   ```env
   MOCK_MODE=false
   SOLANA_RPC_URL=https://api.devnet.solana.com
   WALLET_PRIVATE_KEY=your_devnet_wallet
   ```

## 📄 License

MIT

---

**Built with**: TypeScript, Fastify, BullMQ, PostgreSQL, Redis, WebSocket

**Status**: ✅ Fully Functional | 🧪 14+ Tests Passing | 📊 Production Ready
