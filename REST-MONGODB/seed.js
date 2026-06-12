const { MongoClient, ObjectId } = require('mongodb');
require('dotenv').config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/webservices';

async function seed() {
  const client = new MongoClient(MONGO_URI);
  try {
    await client.connect();
    console.log('Connected to MongoDB for seeding');
    
    const db = client.db();
    const categoriesCollection = db.collection('categories');
    const productsCollection = db.collection('products');
    
    // Clear existing collections
    await categoriesCollection.deleteMany({});
    await productsCollection.deleteMany({});
    console.log('Cleared existing categories and products');
    
    // Insert categories
    const categories = [
      { name: 'Electronics' },
      { name: 'Accessories' },
      { name: 'Appliances' },
      { name: 'Gaming' }
    ];
    const categoryResult = await categoriesCollection.insertMany(categories);
    console.log(`Successfully seeded ${categoryResult.insertedCount} categories`);
    
    // Create name to _id mapping
    const catMap = {};
    const seededCategories = await categoriesCollection.find({}).toArray();
    seededCategories.forEach(cat => {
      catMap[cat.name] = cat._id;
    });

    const sampleProducts = [
      {
        name: 'Smartphone',
        price: 699.99,
        about: 'A premium high-performance mobile device with a stunning screen.',
        categoryIds: [catMap['Electronics']],
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        name: 'Wireless Headphones',
        price: 129.99,
        about: 'Over-ear active noise cancelling bluetooth headphones.',
        categoryIds: [catMap['Accessories'], catMap['Electronics']],
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        name: 'Coffee Maker',
        price: 79.99,
        about: 'Automatic drip coffee maker with an integrated thermal carafe.',
        categoryIds: [catMap['Appliances']],
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        name: 'Mechanical Keyboard',
        price: 119.99,
        about: 'RGB backlit tactile gaming keyboard with brown switches.',
        categoryIds: [catMap['Accessories'], catMap['Gaming']],
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        name: 'Counter-Strike',
        price: 14.99,
        about: 'A classic competitive tactical multiplayer FPS game.',
        categoryIds: [catMap['Gaming']],
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        name: 'Stardew Valley',
        price: 13.99,
        about: 'A relaxing and immersive country-life RPG and farming game.',
        categoryIds: [catMap['Gaming']],
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        name: 'Minecraft',
        price: 26.99,
        about: 'An open-world sandbox building and survival adventure game.',
        categoryIds: [catMap['Gaming']],
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        name: 'Cyberpunk 2077',
        price: 49.99,
        about: 'An open-world action RPG set in Night City with hybrid FPS elements.',
        categoryIds: [catMap['Gaming']],
        review_ids: [],
        score_total: 0,
        created_at: new Date(),
        updated_at: new Date()
      }
    ];

    // Insert new products
    const productResult = await productsCollection.insertMany(sampleProducts);
    console.log(`Successfully seeded ${productResult.insertedCount} products`);
  } catch (error) {
    console.error('Error seeding data:', error);
  } finally {
    await client.close();
  }
}

seed();
