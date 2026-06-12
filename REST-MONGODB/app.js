const { MongoClient } = require('mongodb');
require('dotenv').config();

// Connection URL
const url = process.env.MONGO_URI || 'mongodb://localhost:27017/webservices';
const client = new MongoClient(url);

async function main() {
  try {
    // Use connect method to connect to the server
    await client.connect();
    console.log('Connected successfully to database server');
    
    const db = client.db();
    const collection = db.collection('documents');

    // Clean collection first for a clean demo run
    await collection.deleteMany({});
    console.log('Cleaned "documents" collection');

    // 1. Insert Documents
    const insertResult = await collection.insertMany([{ a: 1 }, { a: 2 }, { a: 3 }]);
    console.log('Inserted documents =>', insertResult);

    // 2. Find All Documents
    const findResult = await collection.find({}).toArray();
    console.log('Found documents =>', findResult);

    // 3. Find Documents with a Query Filter
    const filteredDocs = await collection.find({ a: 3 }).toArray();
    console.log('Found documents filtered by { a: 3 } =>', filteredDocs);

    // 4. Update a document
    const updateResult = await collection.updateOne({ a: 3 }, { $set: { b: 1 } });
    console.log('Updated documents =>', updateResult);

    // Verify update
    const postUpdateDocs = await collection.find({ a: 3 }).toArray();
    console.log('Document with { a: 3 } after update =>', postUpdateDocs);

    // 5. Remove a document
    const deleteResult = await collection.deleteMany({ a: 3 });
    console.log('Deleted documents =>', deleteResult);

    // Verify deletion
    const allDocsAfterDelete = await collection.find({}).toArray();
    console.log('All documents after deletion =>', allDocsAfterDelete);

    // 6. Index a Collection
    const indexName = await collection.createIndex({ a: 1 });
    console.log('Created index =>', indexName);

  } catch (err) {
    console.error('An error occurred:', err);
  } finally {
    // Close connection
    await client.close();
    console.log('Connection closed');
  }
}

main();
