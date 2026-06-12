require('dotenv').config();
const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const { z } = require('zod');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3001;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/analytics';

let client;
let db;
let viewsCollection;
let actionsCollection;
let goalsCollection;

// Establish database connection
async function connectDB() {
  try {
    client = new MongoClient(MONGO_URI);
    await client.connect();
    db = client.db();
    viewsCollection = db.collection('views');
    actionsCollection = db.collection('actions');
    goalsCollection = db.collection('goals');
    console.log('Connected to MongoDB analytics database successfully');
  } catch (err) {
    console.error('Failed to connect to MongoDB analytics database', err);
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
const CreateViewSchema = z.object({
  source: z.string().min(1, 'Source is required'),
  url: z.string().min(1, 'URL is required'),
  visitor: z.string().min(1, 'Visitor is required'),
  meta: z.record(z.any()).optional().default({}),
});

const CreateActionSchema = z.object({
  source: z.string().min(1, 'Source is required'),
  url: z.string().min(1, 'URL is required'),
  action: z.string().min(1, 'Action name is required'),
  visitor: z.string().min(1, 'Visitor is required'),
  meta: z.record(z.any()).optional().default({}),
});

const CreateGoalSchema = z.object({
  source: z.string().min(1, 'Source is required'),
  url: z.string().min(1, 'URL is required'),
  goal: z.string().min(1, 'Goal name is required'),
  visitor: z.string().min(1, 'Visitor is required'),
  meta: z.record(z.any()).optional().default({}),
});

const createViewRequestSchema = z.object({
  body: CreateViewSchema,
});

const createActionRequestSchema = z.object({
  body: CreateActionSchema,
});

const createGoalRequestSchema = z.object({
  body: CreateGoalSchema,
});

const goalIdParamSchema = z.object({
  params: z.object({
    goalId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Goal ID must be a valid 24-character hexadecimal ObjectId'),
  }),
});

// Helper to format document list response
const formatDoc = (doc) => {
  if (!doc) return null;
  const formatted = { ...doc, id: doc._id.toString() };
  delete formatted._id;
  return formatted;
};

// 1. Views Routes
app.get('/views', async (req, res, next) => {
  try {
    const { visitor, source } = req.query;
    const match = {};
    if (visitor) match.visitor = visitor;
    if (source) match.source = source;

    const views = await viewsCollection.find(match).sort({ createdAt: -1 }).toArray();
    res.json(views.map(formatDoc));
  } catch (err) {
    next(err);
  }
});

app.post('/views', validate(createViewRequestSchema), async (req, res, next) => {
  try {
    const { source, url, visitor, meta } = req.body;
    const document = {
      source,
      url,
      visitor,
      meta,
      createdAt: new Date(),
    };
    const ack = await viewsCollection.insertOne(document);
    res.status(201).json({ id: ack.insertedId.toString(), ...document });
  } catch (err) {
    next(err);
  }
});

// 2. Actions Routes
app.get('/actions', async (req, res, next) => {
  try {
    const { visitor, action, source } = req.query;
    const match = {};
    if (visitor) match.visitor = visitor;
    if (action) match.action = action;
    if (source) match.source = source;

    const actions = await actionsCollection.find(match).sort({ createdAt: -1 }).toArray();
    res.json(actions.map(formatDoc));
  } catch (err) {
    next(err);
  }
});

app.post('/actions', validate(createActionRequestSchema), async (req, res, next) => {
  try {
    const { source, url, action, visitor, meta } = req.body;
    const document = {
      source,
      url,
      action,
      visitor,
      meta,
      createdAt: new Date(),
    };
    const ack = await actionsCollection.insertOne(document);
    res.status(201).json({ id: ack.insertedId.toString(), ...document });
  } catch (err) {
    next(err);
  }
});

// 3. Goals Routes
app.get('/goals', async (req, res, next) => {
  try {
    const { visitor, goal, source } = req.query;
    const match = {};
    if (visitor) match.visitor = visitor;
    if (goal) match.goal = goal;
    if (source) match.source = source;

    const goals = await goalsCollection.find(match).sort({ createdAt: -1 }).toArray();
    res.json(goals.map(formatDoc));
  } catch (err) {
    next(err);
  }
});

app.post('/goals', validate(createGoalRequestSchema), async (req, res, next) => {
  try {
    const { source, url, goal, visitor, meta } = req.body;
    const document = {
      source,
      url,
      goal,
      visitor,
      meta,
      createdAt: new Date(),
    };
    const ack = await goalsCollection.insertOne(document);
    res.status(201).json({ id: ack.insertedId.toString(), ...document });
  } catch (err) {
    next(err);
  }
});

// 4. Aggregated Goal Details Route
app.get('/goals/:goalId/details', validate(goalIdParamSchema), async (req, res, next) => {
  try {
    const { goalId } = req.params;

    const pipeline = [
      { $match: { _id: new ObjectId(goalId) } },
      {
        $lookup: {
          from: 'views',
          localField: 'visitor',
          foreignField: 'visitor',
          as: 'views',
        },
      },
      {
        $lookup: {
          from: 'actions',
          localField: 'visitor',
          foreignField: 'visitor',
          as: 'actions',
        },
      },
    ];

    const results = await goalsCollection.aggregate(pipeline).toArray();

    if (results.length === 0) {
      return res.status(404).json({ error: 'Goal not found' });
    }

    const goalDoc = results[0];
    
    // Format response to follow consistent camelCase / id structures
    const formatted = {
      id: goalDoc._id.toString(),
      source: goalDoc.source,
      url: goalDoc.url,
      goal: goalDoc.goal,
      visitor: goalDoc.visitor,
      meta: goalDoc.meta,
      createdAt: goalDoc.createdAt,
      views: (goalDoc.views || []).map(formatDoc),
      actions: (goalDoc.actions || []).map(formatDoc),
    };

    res.json(formatted);
  } catch (err) {
    next(err);
  }
});

// Root route
app.get('/', (req, res) => {
  res.json({
    name: 'REST-ANALYTICS API',
    description: 'MongoDB-backed logging service with visitor aggregation details',
    status: 'running'
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message,
  });
});

// Connect to DB and Start Listening
connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`Analytics API is running on http://localhost:${PORT}`);
  });
});
