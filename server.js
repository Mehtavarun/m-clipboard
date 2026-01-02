const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");
const socketIo = require("socket.io");
const fs = require("fs");
const path = require("path");

const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handle = app.getRequestHandler();

const DATA_FILE = path.join(__dirname, "rooms.json");
let rooms = {};
if (fs.existsSync(DATA_FILE)) {
  try {
    rooms = JSON.parse(fs.readFileSync(DATA_FILE));
  } catch (e) {}
} else {
  fs.writeFileSync(DATA_FILE, JSON.stringify({}));
}
function saveRooms() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(rooms, null, 2));
}

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const io = socketIo(server, {
    path: "/socket.io",
    maxHttpBufferSize: 5e7,
  });

  io.on("connection", (socket) => {
    socket.on("create_room", ({ roomName, password }) => {
      if (rooms[roomName]) return socket.emit("error_msg", "Room exists!");
      rooms[roomName] = { password };
      saveRooms();
      socket.join(roomName);
      socket.emit("room_joined", { roomName });
    });

    socket.on("join_room", ({ roomName, password }) => {
      if (!rooms[roomName] || rooms[roomName].password !== password) {
        return socket.emit("error_msg", "Invalid credentials");
      }
      socket.join(roomName);
      socket.emit("room_joined", { roomName });
    });

    socket.on("copy_data", (payload) => {
      const rooms = Array.from(socket.rooms);
      const room = rooms.find((r) => r !== socket.id);
      if (room) socket.to(room).emit("incoming_data", payload);
    });
  });

  const PORT = process.env.PORT || 5555;
  server.listen(PORT, "0.0.0.0", (err) => {
    if (err) throw err;
    console.log(`> App running on port ${PORT}`);
  });
});
