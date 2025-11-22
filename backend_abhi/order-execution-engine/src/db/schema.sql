-- Order Execution Engine Database Schema

-- Create orders table
CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(21) PRIMARY KEY, -- nanoid
  user_id VARCHAR(255),
  
  -- Order parameters
  token_in VARCHAR(50) NOT NULL,
  token_out VARCHAR(50) NOT NULL,
  amount DECIMAL(20, 8) NOT NULL,
  order_type VARCHAR(20) NOT NULL DEFAULT 'market', -- market, limit, sniper
  
  -- Status tracking
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, routing, building, submitted, confirmed, failed
  
  -- DEX routing
  selected_dex VARCHAR(20), -- raydium, meteora
  raydium_quote JSONB,
  meteora_quote JSONB,
  routing_decision JSONB,
  
  -- Execution details
  tx_hash VARCHAR(255),
  executed_price DECIMAL(20, 8),
  slippage DECIMAL(10, 6),
  gas_fee DECIMAL(20, 8),
  
  -- Error handling
  error_message TEXT,
  retry_count INTEGER DEFAULT 0,
  
  -- Metadata
  metadata JSONB,
  
  -- Timestamps
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  confirmed_at TIMESTAMP WITH TIME ZONE
);

-- Create indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_token_pair ON orders(token_in, token_out);

-- Create order_status_history table for audit trail
CREATE TABLE IF NOT EXISTS order_status_history (
  id SERIAL PRIMARY KEY,
  order_id VARCHAR(21) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL,
  details JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON order_status_history(order_id);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Create trigger to automatically update updated_at
CREATE TRIGGER update_orders_updated_at BEFORE UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
