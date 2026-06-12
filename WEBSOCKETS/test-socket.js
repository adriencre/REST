const { io } = require('socket.io-client');

const socket = io('http://localhost:3000');

socket.on('connect', () => {
  console.log('Connected to server successfully');
  // Emit chat message
  socket.emit('chat message', { text: 'Hello from automated test!', senderId: socket.id });
});

socket.on('chat message', (msg) => {
  console.log('Received broadcasted message:', msg);
  if (msg.text === 'Hello from automated test!') {
    console.log('Test PASSED!');
    socket.disconnect();
    process.exit(0);
  }
});

setTimeout(() => {
  console.error('Test TIMEOUT!');
  socket.disconnect();
  process.exit(1);
}, 5000);
