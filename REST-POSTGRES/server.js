require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const swaggerUi = require('swagger-ui-express');
const { z } = require('zod');

// Validation Middleware
const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse({
    body: req.body,
    query: req.query,
    params: req.params,
  });

  if (!result.success) {
    return res.status(400).json({
      error: 'Validation Error',
      details: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  // Replace req properties with validated/coerced data if they are defined in the schema
  if (result.data.body !== undefined) req.body = result.data.body;
  if (result.data.query !== undefined) req.query = result.data.query;
  if (result.data.params !== undefined) req.params = result.data.params;
  next();
};

// Zod Schemas
const idParamSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be an integer').transform(Number),
  }),
});

const createUserSchema = z.object({
  body: z.object({
    name: z.string().min(1, 'Name is required').max(255),
    email: z.string().email('Invalid email address').max(255),
  }),
});

const updateUserSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be an integer').transform(Number),
  }),
  body: z.object({
    name: z.string().min(1).max(255).optional(),
    email: z.string().email('Invalid email address').max(255).optional(),
  }),
});

const getProductsSchema = z.object({
  query: z.object({
    name: z.string().optional(),
    about: z.string().optional(),
    price: z.preprocess(
      (val) => (typeof val === 'string' && val.trim() !== '' ? Number(val) : val),
      z.number({ invalid_type_error: 'Price must be a number' }).nonnegative('Price must be a valid non-negative number')
    ).optional(),
  }),
});

const createProductSchema = z.object({
  body: z.object({
    name: z.string().min(1, 'Name is required').max(255),
    price: z.preprocess(
      (val) => (typeof val === 'string' && val.trim() !== '' ? Number(val) : val),
      z.number({ required_error: 'Price is required', invalid_type_error: 'Price must be a number' }).nonnegative('Price must be a valid non-negative number')
    ),
    about: z.string().optional().nullable(),
  }),
});

const updateProductSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be an integer').transform(Number),
  }),
  body: z.object({
    name: z.string().min(1).max(255).optional(),
    price: z.preprocess(
      (val) => (typeof val === 'string' && val.trim() !== '' ? Number(val) : val),
      z.number({ invalid_type_error: 'Price must be a number' }).nonnegative('Price must be a valid non-negative number')
    ).optional(),
    about: z.string().optional().nullable(),
  }),
});

const createReviewSchema = z.object({
  body: z.object({
    userId: z.preprocess(
      (val) => (val !== undefined && val !== null ? Number(val) : val),
      z.number({ required_error: 'userId is required' }).int().positive()
    ),
    productId: z.preprocess(
      (val) => (val !== undefined && val !== null ? Number(val) : val),
      z.number({ required_error: 'productId is required' }).int().positive()
    ),
    score: z.preprocess(
      (val) => (val !== undefined && val !== null ? Number(val) : val),
      z.number({ required_error: 'score is required' }).int().min(1, 'Score must be an integer between 1 and 5').max(5, 'Score must be an integer between 1 and 5')
    ),
    content: z.string().min(1, 'content is required'),
  }),
});

const updateReviewSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be an integer').transform(Number),
  }),
  body: z.object({
    score: z.preprocess(
      (val) => (val !== undefined && val !== null ? Number(val) : val),
      z.number().int().min(1, 'Score must be an integer between 1 and 5').max(5, 'Score must be an integer between 1 and 5')
    ).optional(),
    content: z.string().min(1).optional(),
  }),
});

const createOrderSchema = z.object({
  body: z.object({
    userId: z.preprocess(
      (val) => (val !== undefined && val !== null ? Number(val) : val),
      z.number({ required_error: 'userId is required' }).int().positive()
    ),
    productIds: z.array(
      z.preprocess(
        (val) => (val !== undefined && val !== null ? Number(val) : val),
        z.number().int().positive()
      )
    ).nonempty('productIds must be a non-empty array'),
    payment: z.preprocess(
      (val) => (val === 'true' || val === true ? true : val === 'false' || val === false ? false : val),
      z.boolean().optional().default(false)
    ),
  }),
});

const updateOrderSchema = z.object({
  params: z.object({
    id: z.string().regex(/^\d+$/, 'ID must be an integer').transform(Number),
  }),
  body: z.object({
    userId: z.preprocess(
      (val) => (val !== undefined && val !== null ? Number(val) : val),
      z.number().int().positive()
    ).optional(),
    productIds: z.array(
      z.preprocess(
        (val) => (val !== undefined && val !== null ? Number(val) : val),
        z.number().int().positive()
      )
    ).nonempty('productIds must be a non-empty array').optional(),
    payment: z.preprocess(
      (val) => (val === 'true' || val === true ? true : val === 'false' || val === false ? false : val),
      z.boolean()
    ).optional(),
  }),
});

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

const db = {
  query: (text, params) => pool.query(text, params),
  pool
};

const swaggerDocument = require('./swagger.json');
swaggerDocument.servers = [{ url: `http://localhost:${PORT}` }];
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

const populateProductReviews = async (product) => {
  if (!product) return null;
  if (!product.review_ids || product.review_ids.length === 0) {
    product.reviews = [];
    return product;
  }
  const reviewsResult = await db.query(
    'SELECT * FROM reviews WHERE id = ANY($1::int[]) ORDER BY created_at DESC',
    [product.review_ids]
  );
  product.reviews = reviewsResult.rows;
  return product;
};

const populateOrder = async (order) => {
  if (!order) return null;

  const userResult = await db.query('SELECT * FROM users WHERE id = $1', [order.user_id]);
  order.user = userResult.rows.length > 0 ? userResult.rows[0] : null;

  if (order.product_ids && order.product_ids.length > 0) {
    const uniqueIds = [...new Set(order.product_ids)];
    const productsResult = await db.query(
      'SELECT * FROM products WHERE id = ANY($1::int[])',
      [uniqueIds]
    );
    
    const productsMap = {};
    productsResult.rows.forEach(p => {
      productsMap[p.id] = p;
    });

    order.products = order.product_ids
      .map(id => productsMap[id])
      .filter(Boolean);
  } else {
    order.products = [];
  }

  return order;
};

const formatOrderResponse = (order) => {
  if (!order) return null;
  return {
    id: order.id,
    userId: order.user_id,
    productIds: order.product_ids,
    total: parseFloat(order.total),
    payment: order.payment,
    user: order.user || null,
    products: order.products || [],
    createdAt: order.created_at,
    updatedAt: order.updated_at
  };
};

app.get('/users', async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM users ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

app.get('/users/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await db.query('SELECT * FROM users WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

app.post('/users', validate(createUserSchema), async (req, res, next) => {
  try {
    const { name, email } = req.body;
    const result = await db.query(
      'INSERT INTO users (name, email) VALUES ($1, $2) RETURNING *',
      [name, email]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Email already exists' });
    }
    next(err);
  }
});

app.put('/users/:id', validate(updateUserSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, email } = req.body;
    
    const userCheck = await db.query('SELECT * FROM users WHERE id = $1', [id]);
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const updatedName = name !== undefined ? name : userCheck.rows[0].name;
    const updatedEmail = email !== undefined ? email : userCheck.rows[0].email;
    
    const result = await db.query(
      'UPDATE users SET name = $1, email = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING *',
      [updatedName, updatedEmail, id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Email already exists' });
    }
    next(err);
  }
});

app.delete('/users/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await db.query('DELETE FROM users WHERE id = $1 RETURNING *', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    next(err);
  }
});

app.get('/products', validate(getProductsSchema), async (req, res, next) => {
  try {
    const { name, about, price } = req.query;
    let queryText = 'SELECT * FROM products';
    const queryParams = [];
    const conditions = [];

    if (name) {
      queryParams.push(`%${name}%`);
      conditions.push(`name ILIKE $${queryParams.length}`);
    }
    if (about) {
      queryParams.push(`%${about}%`);
      conditions.push(`about ILIKE $${queryParams.length}`);
    }
    if (price !== undefined) {
      queryParams.push(price);
      conditions.push(`price <= $${queryParams.length}`);
    }

    if (conditions.length > 0) {
      queryText += ' WHERE ' + conditions.join(' AND ');
    }
    queryText += ' ORDER BY id ASC';

    const result = await db.query(queryText, queryParams);
    const populated = await Promise.all(result.rows.map(populateProductReviews));
    res.json(populated);
  } catch (err) {
    next(err);
  }
});

app.get('/products/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await db.query('SELECT * FROM products WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    const populated = await populateProductReviews(result.rows[0]);
    res.json(populated);
  } catch (err) {
    next(err);
  }
});

app.post('/products', validate(createProductSchema), async (req, res, next) => {
  try {
    const { name, price, about } = req.body;
    const result = await db.query(
      'INSERT INTO products (name, price, about) VALUES ($1, $2, $3) RETURNING *',
      [name, price, about || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

app.put('/products/:id', validate(updateProductSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, price, about } = req.body;
    
    const productCheck = await db.query('SELECT * FROM products WHERE id = $1', [id]);
    if (productCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    
    const updatedName = name !== undefined ? name : productCheck.rows[0].name;
    const updatedPrice = price !== undefined ? price : productCheck.rows[0].price;
    const updatedAbout = about !== undefined ? about : productCheck.rows[0].about;
    
    const result = await db.query(
      'UPDATE products SET name = $1, price = $2, about = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4 RETURNING *',
      [updatedName, updatedPrice, updatedAbout, id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

app.delete('/products/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await db.query('DELETE FROM products WHERE id = $1 RETURNING *', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json({ message: 'Product deleted successfully' });
  } catch (err) {
    next(err);
  }
});

app.get('/reviews', async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM reviews ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

app.get('/reviews/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await db.query('SELECT * FROM reviews WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Review not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

app.post('/reviews', validate(createReviewSchema), async (req, res, next) => {
  const client = db.pool;
  try {
    const { userId, productId, score, content } = req.body;
    
    const userCheck = await client.query('SELECT 1 FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      return res.status(400).json({ error: 'User does not exist' });
    }
    
    const productCheck = await client.query('SELECT 1 FROM products WHERE id = $1', [productId]);
    if (productCheck.rows.length === 0) {
      return res.status(400).json({ error: 'Product does not exist' });
    }
    
    await client.query('BEGIN');
    
    const reviewResult = await client.query(
      'INSERT INTO reviews (user_id, product_id, score, content) VALUES ($1, $2, $3, $4) RETURNING *',
      [userId, productId, score, content]
    );
    
    const createdReview = reviewResult.rows[0];
    
    await client.query(
      'UPDATE products SET review_ids = array_append(review_ids, $1), score_total = score_total + $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
      [createdReview.id, score, productId]
    );
    
    await client.query('COMMIT');
    res.status(201).json(createdReview);
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  }
});

app.put('/reviews/:id', validate(updateReviewSchema), async (req, res, next) => {
  const client = db.pool;
  try {
    const { id } = req.params;
    const { score, content } = req.body;
    
    const existingResult = await client.query('SELECT * FROM reviews WHERE id = $1', [id]);
    if (existingResult.rows.length === 0) {
      return res.status(404).json({ error: 'Review not found' });
    }
    
    const oldReview = existingResult.rows[0];
    const newScore = score !== undefined ? score : oldReview.score;
    const newContent = content !== undefined ? content : oldReview.content;
    
    await client.query('BEGIN');
    
    const updateResult = await client.query(
      'UPDATE reviews SET score = $1, content = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING *',
      [newScore, newContent, id]
    );
    
    const scoreDiff = newScore - oldReview.score;
    if (scoreDiff !== 0) {
      await client.query(
        'UPDATE products SET score_total = score_total + $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [scoreDiff, oldReview.product_id]
      );
    }
    
    await client.query('COMMIT');
    res.json(updateResult.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  }
});

app.delete('/reviews/:id', validate(idParamSchema), async (req, res, next) => {
  const client = db.pool;
  try {
    const { id } = req.params;
    
    const existingResult = await client.query('SELECT * FROM reviews WHERE id = $1', [id]);
    if (existingResult.rows.length === 0) {
      return res.status(404).json({ error: 'Review not found' });
    }
    
    const reviewToDelete = existingResult.rows[0];
    
    await client.query('BEGIN');
    await client.query('DELETE FROM reviews WHERE id = $1', [id]);
    
    await client.query(
      'UPDATE products SET review_ids = array_remove(review_ids, $1), score_total = score_total - $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
      [reviewToDelete.id, reviewToDelete.score, reviewToDelete.product_id]
    );
    
    await client.query('COMMIT');
    res.json({ message: 'Review deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  }
});

app.get('/orders', async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM orders ORDER BY id ASC');
    const populated = await Promise.all(result.rows.map(populateOrder));
    res.json(populated.map(formatOrderResponse));
  } catch (err) {
    next(err);
  }
});

app.get('/orders/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await db.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const populated = await populateOrder(result.rows[0]);
    res.json(formatOrderResponse(populated));
  } catch (err) {
    next(err);
  }
});

app.post('/orders', validate(createOrderSchema), async (req, res, next) => {
  try {
    const { userId, productIds, payment } = req.body;

    const userCheck = await db.query('SELECT 1 FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      return res.status(400).json({ error: 'User does not exist' });
    }

    const uniqueIds = [...new Set(productIds)];
    const productsResult = await db.query(
      'SELECT id, price FROM products WHERE id = ANY($1::int[])',
      [uniqueIds]
    );

    const priceMap = {};
    productsResult.rows.forEach(p => {
      priceMap[p.id] = parseFloat(p.price);
    });

    for (const pId of productIds) {
      if (priceMap[pId] === undefined) {
        return res.status(400).json({ error: `Product with ID ${pId} does not exist` });
      }
    }

    let sum = 0;
    for (const pId of productIds) {
      sum += priceMap[pId];
    }
    const total = parseFloat((sum * 1.2).toFixed(2));

    const insertResult = await db.query(
      'INSERT INTO orders (user_id, product_ids, total, payment) VALUES ($1, $2, $3, $4) RETURNING *',
      [userId, productIds, total, payment]
    );

    const populated = await populateOrder(insertResult.rows[0]);
    res.status(201).json(formatOrderResponse(populated));
  } catch (err) {
    next(err);
  }
});

app.put('/orders/:id', validate(updateOrderSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { userId, productIds, payment } = req.body;

    const existingResult = await db.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (existingResult.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    const order = existingResult.rows[0];
    let targetUserId = userId !== undefined ? userId : order.user_id;
    let targetProductIds = productIds !== undefined ? productIds : order.product_ids;
    let targetPayment = payment !== undefined ? payment : order.payment;
    
    if (userId !== undefined) {
      const userCheck = await db.query('SELECT 1 FROM users WHERE id = $1', [targetUserId]);
      if (userCheck.rows.length === 0) {
        return res.status(400).json({ error: 'User does not exist' });
      }
    }

    let total = order.total;
    if (productIds !== undefined) {
      const uniqueIds = [...new Set(targetProductIds)];
      const productsResult = await db.query(
        'SELECT id, price FROM products WHERE id = ANY($1::int[])',
        [uniqueIds]
      );

      const priceMap = {};
      productsResult.rows.forEach(p => {
        priceMap[p.id] = parseFloat(p.price);
      });

      for (const pId of targetProductIds) {
        if (priceMap[pId] === undefined) {
          return res.status(400).json({ error: `Product with ID ${pId} does not exist` });
        }
      }

      let sum = 0;
      for (const pId of targetProductIds) {
        sum += priceMap[pId];
      }
      total = parseFloat((sum * 1.2).toFixed(2));
    }

    const result = await db.query(
      'UPDATE orders SET user_id = $1, product_ids = $2, total = $3, payment = $4, updated_at = CURRENT_TIMESTAMP WHERE id = $5 RETURNING *',
      [targetUserId, targetProductIds, total, targetPayment, id]
    );

    const populated = await populateOrder(result.rows[0]);
    res.json(formatOrderResponse(populated));
  } catch (err) {
    next(err);
  }
});

app.delete('/orders/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await db.query('DELETE FROM orders WHERE id = $1 RETURNING *', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json({ message: 'Order deleted successfully' });
  } catch (err) {
    next(err);
  }
});

app.get('/f2p-games', async (req, res, next) => {
  try {
    const queryString = new URLSearchParams(req.query).toString();
    const url = `https://www.freetogame.com/api/games${queryString ? '?' + queryString : ''}`;
    const response = await fetch(url);
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to fetch from FreeToGame API' });
    }
    const data = await response.json();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

app.get('/f2p-games/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const url = `https://www.freetogame.com/api/game?id=${id}`;
    const response = await fetch(url);
    if (response.status === 404) {
      return res.status(404).json({ error: 'Game not found on FreeToGame' });
    }
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to fetch game details from FreeToGame API' });
    }
    const data = await response.json();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

app.get('/', (req, res) => {
  res.send(`
    <h1>WebServices REST API</h1>
    <p>API runs in single-file mode.</p>
  `);
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message
  });
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
