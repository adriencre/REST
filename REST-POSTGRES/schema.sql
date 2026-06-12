-- Drop tables if they exist
DROP TABLE IF EXISTS reviews CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- 1. Create Users table
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Create Products table
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    price NUMERIC(10, 2) NOT NULL,
    about TEXT,
    review_ids INTEGER[] DEFAULT '{}',
    score_total INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Create Orders table
CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    product_ids INTEGER[] DEFAULT '{}',
    total NUMERIC(10, 2) NOT NULL,
    payment BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Create Reviews table
CREATE TABLE reviews (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
    score INTEGER CHECK (score BETWEEN 1 AND 5) NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert Sample Users
INSERT INTO users (name, email) VALUES
('Alice Smith', 'alice@example.com'),
('Bob Jones', 'bob@example.com'),
('Valentin Montagne', 'valentin@example.com');

-- Insert Sample Products
INSERT INTO products (name, price, about) VALUES
('Smartphone', 699.99, 'A premium high-performance mobile device with a stunning screen.'),
('Wireless Headphones', 129.99, 'Over-ear active noise cancelling bluetooth headphones.'),
('Coffee Maker', 79.99, 'Automatic drip coffee maker with an integrated thermal carafe.'),
('Mechanical Keyboard', 119.99, 'RGB backlit tactile gaming keyboard with brown switches.'),
('Counter-Strike', 14.99, 'A classic competitive tactical multiplayer FPS game.'),
('Stardew Valley', 13.99, 'A relaxing and immersive country-life RPG and farming game.'),
('Minecraft', 26.99, 'An open-world sandbox building and survival adventure game.'),
('Cyberpunk 2077', 49.99, 'An open-world action RPG set in Night City with hybrid FPS elements.');

-- Insert Sample Reviews & Update Products with their reviews and scores
-- Review 1: User 1 reviews Product 1
INSERT INTO reviews (user_id, product_id, score, content) 
VALUES (1, 1, 5, 'Absolutely amazing smartphone! Extremely fast.');

-- Review 2: User 2 reviews Product 1
INSERT INTO reviews (user_id, product_id, score, content) 
VALUES (2, 1, 4, 'Great phone but a bit expensive.');

-- Review 3: User 1 reviews Product 2
INSERT INTO reviews (user_id, product_id, score, content) 
VALUES (1, 2, 4, 'Very comfortable headphones, good sound quality.');

-- Update Products with seeded reviews and scores
-- For product 1 (Smartphone): reviews IDs 1 & 2, total score 9
UPDATE products SET review_ids = '{1, 2}', score_total = 9 WHERE id = 1;
-- For product 2 (Wireless Headphones): review ID 3, total score 4
UPDATE products SET review_ids = '{3}', score_total = 4 WHERE id = 2;

-- Insert Sample Orders (calculated total = product prices sum * 1.2)
-- Order 1: User 1 buys Smartphone (699.99) -> total = 699.99 * 1.2 = 839.99
INSERT INTO orders (user_id, product_ids, total, payment) 
VALUES (1, '{1}', 839.99, true);

-- Order 2: User 2 buys Headphones (129.99) and Coffee Maker (79.99) -> total = (129.99 + 79.99) * 1.2 = 251.98
INSERT INTO orders (user_id, product_ids, total, payment) 
VALUES (2, '{2, 3}', 251.98, false);
