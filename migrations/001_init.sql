CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS riders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT UNIQUE,
  max_capacity NUMERIC(8,2) NOT NULL CHECK (max_capacity > 0),
  current_load NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (current_load >= 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  location_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (current_load <= max_capacity)
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  delivery_latitude DOUBLE PRECISION NOT NULL,
  delivery_longitude DOUBLE PRECISION NOT NULL,
  carrying_weight NUMERIC(8,2) NOT NULL CHECK (carrying_weight > 0),
  status TEXT NOT NULL DEFAULT 'PLACED'
    CHECK (status IN ('PLACED','PREPARING','READY','ASSIGNED','PICKED_UP','DELIVERED','CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id),
  rider_id UUID NOT NULL REFERENCES riders(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','COMPLETED','CANCELLED'))
);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_riders_available ON riders(is_available);
CREATE INDEX IF NOT EXISTS idx_assignments_rider_status ON assignments(rider_id, status);
CREATE INDEX IF NOT EXISTS idx_riders_location ON riders(latitude, longitude);
