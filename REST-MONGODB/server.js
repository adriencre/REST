require('dotenv').config();
const express = require('express');
const { createServer } = require('node:http');
const { Server } = require('socket.io');
const { MongoClient, ObjectId } = require('mongodb');
const { z } = require('zod');
const path = require('path');

const app = express();
const server = createServer(app);
const io = new Server(server);

app.use(express.json());

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/webservices';
const PORT = process.env.PORT || 3000;

let client;
let db;
let productsCollection;
let categoriesCollection;

// Establish database connection
async function connectDB() {
  try {
    client = new MongoClient(MONGO_URI);
    await client.connect();
    db = client.db();
    productsCollection = db.collection('products');
    categoriesCollection = db.collection('categories');
    console.log('Connected to MongoDB successfully');
  } catch (err) {
    console.error('Failed to connect to MongoDB', err);
    process.exit(1);
  }
}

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

  // Replace req properties with validated/coerced data
  if (result.data.body !== undefined) req.body = result.data.body;
  if (result.data.query !== undefined) req.query = result.data.query;
  if (result.data.params !== undefined) req.params = result.data.params;
  next();
};

// Zod Schemas
const idParamSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'ID must be a valid 24-character hexadecimal ObjectId'),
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

const CategorySchema = z.object({
  _id: z.string(),
  name: z.string(),
});
const CreateCategorySchema = CategorySchema.omit({ _id: true });

const createCategorySchema = z.object({
  body: CreateCategorySchema,
});

const updateCategorySchema = z.object({
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'ID must be a valid 24-character hexadecimal ObjectId'),
  }),
  body: z.object({
    name: z.string().min(1).optional(),
  }),
});

const ProductSchema = z.object({
  _id: z.string(),
  name: z.string(),
  about: z.string(),
  price: z.number().positive(),
  categoryIds: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid Category ID')),
});
const CreateProductSchema = ProductSchema.omit({ _id: true });

const createProductSchema = z.object({
  body: CreateProductSchema,
});

const updateProductSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'ID must be a valid 24-character hexadecimal ObjectId'),
  }),
  body: z.object({
    name: z.string().min(1).max(255).optional(),
    price: z.preprocess(
      (val) => (typeof val === 'string' && val.trim() !== '' ? Number(val) : val),
      z.number({ invalid_type_error: 'Price must be a number' }).nonnegative('Price must be a valid non-negative number')
    ).optional(),
    about: z.string().optional().nullable(),
    categoryIds: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid Category ID')).optional(),
  }),
});

// Helper function to format MongoDB document response
const formatProductResponse = (product) => {
  if (!product) return null;
  return {
    id: product._id.toString(),
    name: product.name,
    price: product.price,
    about: product.about,
    categoryIds: (product.categoryIds || []).map(id => id.toString()),
    categories: (product.categories || []).map(cat => ({
      id: cat._id.toString(),
      name: cat.name
    })),
    review_ids: product.review_ids || [],
    score_total: product.score_total || 0,
    created_at: product.created_at,
    updated_at: product.updated_at
  };
};

// Endpoints
app.get('/products', validate(getProductsSchema), async (req, res, next) => {
  try {
    const { name, about, price } = req.query;
    const match = {};

    if (name) {
      match.name = { $regex: name, $options: 'i' };
    }
    if (about) {
      match.about = { $regex: about, $options: 'i' };
    }
    if (price !== undefined) {
      match.price = { $lte: price };
    }

    const pipeline = [
      { $match: match },
      {
        $lookup: {
          from: 'categories',
          localField: 'categoryIds',
          foreignField: '_id',
          as: 'categories'
        }
      }
    ];

    const products = await productsCollection.aggregate(pipeline).toArray();
    res.json(products.map(formatProductResponse));
  } catch (err) {
    next(err);
  }
});

app.get('/products/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const pipeline = [
      { $match: { _id: new ObjectId(id) } },
      {
        $lookup: {
          from: 'categories',
          localField: 'categoryIds',
          foreignField: '_id',
          as: 'categories'
        }
      }
    ];
    const result = await productsCollection.aggregate(pipeline).toArray();
    if (result.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(formatProductResponse(result[0]));
  } catch (err) {
    next(err);
  }
});

app.post("/products", async (req, res) => {
  const result = await CreateProductSchema.safeParse(req.body);
 
  // If Zod parsed successfully the request body
  if (result.success) {
    const { name, about, price, categoryIds } = result.data;
    const categoryObjectIds = (categoryIds || []).map(id => new ObjectId(id));
 
    const ack = await db
      .collection("products")
      .insertOne({
        name,
        about,
        price,
        categoryIds: categoryObjectIds,
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      });
 
    // Fetch newly created product populated with categories to emit real-time change
    const pipeline = [
      { $match: { _id: ack.insertedId } },
      {
        $lookup: {
          from: 'categories',
          localField: 'categoryIds',
          foreignField: '_id',
          as: 'categories'
        }
      }
    ];
    const createdArr = await productsCollection.aggregate(pipeline).toArray();
    if (createdArr.length > 0) {
      const populated = formatProductResponse(createdArr[0]);
      io.emit('products', { action: 'create', product: populated });
    }
 
    res.send({ _id: ack.insertedId, name, about, price, categoryIds });
  } else {
    res.status(400).send(result);
  }
});

app.put('/products/:id', validate(updateProductSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, price, about, categoryIds } = req.body;

    const productCheck = await productsCollection.findOne({ _id: new ObjectId(id) });
    if (!productCheck) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const updateDoc = {
      $set: {
        updated_at: new Date()
      }
    };
    if (name !== undefined) updateDoc.$set.name = name;
    if (price !== undefined) updateDoc.$set.price = price;
    if (about !== undefined) updateDoc.$set.about = about;
    if (categoryIds !== undefined) {
      updateDoc.$set.categoryIds = categoryIds.map(catId => new ObjectId(catId));
    }

    await productsCollection.updateOne({ _id: new ObjectId(id) }, updateDoc);
    
    const pipeline = [
      { $match: { _id: new ObjectId(id) } },
      {
        $lookup: {
          from: 'categories',
          localField: 'categoryIds',
          foreignField: '_id',
          as: 'categories'
        }
      }
    ];
    const result = await productsCollection.aggregate(pipeline).toArray();
    const formatted = formatProductResponse(result[0]);
    io.emit('products', { action: 'update', product: formatted });
    res.json(formatted);
  } catch (err) {
    next(err);
  }
});

app.delete('/products/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await productsCollection.deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    io.emit('products', { action: 'delete', id: id });
    res.json({ message: 'Product deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// Category CRUD Endpoints
app.get('/categories', async (req, res, next) => {
  try {
    const categories = await categoriesCollection.find({}).toArray();
    res.json(categories.map(cat => ({ id: cat._id.toString(), name: cat.name })));
  } catch (err) {
    next(err);
  }
});

app.get('/categories/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const category = await categoriesCollection.findOne({ _id: new ObjectId(id) });
    if (!category) {
      return res.status(404).json({ error: 'Category not found' });
    }
    res.json({ id: category._id.toString(), name: category.name });
  } catch (err) {
    next(err);
  }
});

app.post('/categories', async (req, res) => {
  const result = await CreateCategorySchema.safeParse(req.body);
  if (result.success) {
    const { name } = result.data;
    const ack = await db.collection('categories').insertOne({ name });
    res.send({ _id: ack.insertedId, name });
  } else {
    res.status(400).send(result);
  }
});

app.put('/categories/:id', validate(updateCategorySchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
    const category = await categoriesCollection.findOne({ _id: new ObjectId(id) });
    if (!category) {
      return res.status(404).json({ error: 'Category not found' });
    }
    await categoriesCollection.updateOne({ _id: new ObjectId(id) }, { $set: { name } });
    res.json({ id, name });
  } catch (err) {
    next(err);
  }
});

app.delete('/categories/:id', validate(idParamSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await categoriesCollection.deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Category not found' });
    }
    res.json({ message: 'Category deleted successfully' });
  } catch (err) {
    next(err);
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'dashboard.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message
  });
});

// Start DB connection then listen
connectDB().then(() => {
  server.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
});
