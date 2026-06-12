require('dotenv').config();
const { MongoClient } = require('mongodb');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/analytics';

async function seed() {
  const client = new MongoClient(MONGO_URI);
  try {
    await client.connect();
    console.log('Connected to MongoDB for seeding');
    const db = client.db();

    // Drop existing collections
    await db.collection('views').drop().catch(() => {});
    await db.collection('actions').drop().catch(() => {});
    await db.collection('goals').drop().catch(() => {});
    console.log('Dropped existing analytics collections');

    // Sample visitors
    const visitor1 = 'visitor_john_123';
    const visitor2 = 'visitor_jane_456';
    const visitor3 = 'visitor_bob_789';

    // Seed Views
    const views = [
      {
        source: 'marketing_campaign_newsletter',
        url: '/home',
        visitor: visitor1,
        meta: { referrer: 'email_newsletter', screenResolution: '1920x1080' },
        createdAt: new Date(Date.now() - 3600000 * 3) // 3 hours ago
      },
      {
        source: 'marketing_campaign_newsletter',
        url: '/products/premium-headphones',
        visitor: visitor1,
        meta: { referrer: 'email_newsletter', productCategory: 'electronics' },
        createdAt: new Date(Date.now() - 3600000 * 2) // 2 hours ago
      },
      {
        source: 'google_search',
        url: '/home',
        visitor: visitor2,
        meta: { browser: 'Chrome', os: 'macOS' },
        createdAt: new Date(Date.now() - 3600000) // 1 hour ago
      },
      {
        source: 'direct',
        url: '/home',
        visitor: visitor3,
        meta: { browser: 'Firefox', device: 'mobile' },
        createdAt: new Date(Date.now() - 3600000 * 4) // 4 hours ago
      },
      {
        source: 'direct',
        url: '/pricing',
        visitor: visitor3,
        meta: { browser: 'Firefox', tier: 'premium' },
        createdAt: new Date(Date.now() - 3600000 * 3.5)
      },
      {
        source: 'direct',
        url: '/checkout',
        visitor: visitor3,
        meta: { browser: 'Firefox' },
        createdAt: new Date(Date.now() - 3600000 * 3)
      }
    ];

    // Seed Actions
    const actions = [
      {
        source: 'marketing_campaign_newsletter',
        url: '/products/premium-headphones',
        action: 'click_add_to_cart',
        visitor: visitor1,
        meta: { productId: 'prod_998877', price: 129.99 },
        createdAt: new Date(Date.now() - 3600000 * 1.8)
      },
      {
        source: 'marketing_campaign_newsletter',
        url: '/products/premium-headphones',
        action: 'open_reviews_modal',
        visitor: visitor1,
        meta: { ratingFilter: '5_stars' },
        createdAt: new Date(Date.now() - 3600000 * 1.9)
      },
      {
        source: 'google_search',
        url: '/home',
        action: 'click_contact_support',
        visitor: visitor2,
        meta: { chatOpened: true },
        createdAt: new Date(Date.now() - 3600000 * 0.9)
      },
      {
        source: 'direct',
        url: '/pricing',
        action: 'select_yearly_plan',
        visitor: visitor3,
        meta: { planId: 'plan_yearly_pro', amount: 240.0 },
        createdAt: new Date(Date.now() - 3600000 * 3.4)
      },
      {
        source: 'direct',
        url: '/checkout',
        action: 'click_submit_payment',
        visitor: visitor3,
        meta: { gateway: 'stripe' },
        createdAt: new Date(Date.now() - 3600000 * 2.9)
      }
    ];

    // Seed Goals
    const goals = [
      {
        source: 'marketing_campaign_newsletter',
        url: '/checkout/success',
        goal: 'purchase_completed',
        visitor: visitor1,
        meta: { transactionId: 'tx_112233', totalValue: 129.99, itemsCount: 1 },
        createdAt: new Date(Date.now() - 3600000 * 1.5)
      },
      {
        source: 'direct',
        url: '/checkout/success',
        goal: 'pro_upgrade_success',
        visitor: visitor3,
        meta: { subscriptionId: 'sub_445566', monthlyValue: 20.0 },
        createdAt: new Date(Date.now() - 3600000 * 2.8)
      }
    ];

    const viewsAck = await db.collection('views').insertMany(views);
    const actionsAck = await db.collection('actions').insertMany(actions);
    const goalsAck = await db.collection('goals').insertMany(goals);

    console.log(`Seeding complete:`);
    console.log(`- Inserted ${viewsAck.insertedCount} page views`);
    console.log(`- Inserted ${actionsAck.insertedCount} actions`);
    console.log(`- Inserted ${goalsAck.insertedCount} goals`);

    // Fetch and display one goal ID to make verification easier
    const seededGoal = await db.collection('goals').findOne({ visitor: visitor1 });
    console.log(`Sample Goal ID for validation: ${seededGoal._id.toString()}`);
  } catch (err) {
    console.error('Error seeding analytics database:', err);
  } finally {
    await client.close();
  }
}

seed();
